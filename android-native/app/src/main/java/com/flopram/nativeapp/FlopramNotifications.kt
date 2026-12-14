package com.flopram.nativeapp

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL

/**
 * Native notification rendering and bookkeeping.
 *
 * Message notifications are keyed by conversation so a new message replaces
 * the previous one instead of stacking noise, while all conversations share a
 * summary group. Every notification action is backed by a real operation:
 * inline reply posts to the same REST endpoint as the composer, mark-as-read
 * emits the existing Socket.IO read event, and decline-call emits the
 * server-side decline event.
 */
internal object FlopramNotifications {
    const val EXTRA_CHAT_ID = "com.flopram.nativeapp.extra.CHAT_ID"
    const val EXTRA_CHAT_TITLE = "com.flopram.nativeapp.extra.CHAT_TITLE"
    const val EXTRA_CALL_ID = "com.flopram.nativeapp.extra.CALL_ID"
    const val EXTRA_CALLER_ID = "com.flopram.nativeapp.extra.CALLER_ID"
    const val EXTRA_CALLER_NAME = "com.flopram.nativeapp.extra.CALLER_NAME"
    const val EXTRA_CALLER_AVATAR = "com.flopram.nativeapp.extra.CALLER_AVATAR"
    const val EXTRA_CALL_TYPE = "com.flopram.nativeapp.extra.CALL_TYPE"
    const val EXTRA_SIGNAL_DATA = "com.flopram.nativeapp.extra.SIGNAL_DATA"
    const val EXTRA_INCOMING_CALL = "com.flopram.nativeapp.extra.INCOMING_CALL"
    const val EXTRA_AUTO_ANSWER = "com.flopram.nativeapp.extra.AUTO_ANSWER"
    const val EXTRA_NOTIFICATION_ID = "com.flopram.nativeapp.extra.NOTIFICATION_ID"
    const val EXTRA_REPLY_TEXT = "com.flopram.nativeapp.extra.REPLY_TEXT"

    const val ACTION_REPLY = "com.flopram.nativeapp.action.REPLY"
    const val ACTION_MARK_READ = "com.flopram.nativeapp.action.MARK_READ"
    const val ACTION_DECLINE_CALL = "com.flopram.nativeapp.action.DECLINE_CALL"
    const val ACTION_END_CALL = "com.flopram.nativeapp.action.END_CALL"

    private const val CHANNEL_MESSAGES = "flopram_messages"
    private const val CHANNEL_CALLS = "flopram_calls"
    private const val CHANNEL_MISSED_CALLS = "flopram_missed_calls"
    private const val CHANNEL_ACCOUNT = "flopram_account"
    const val CHANNEL_SERVICE = "flopram_service"

    private const val GROUP_MESSAGES = "com.flopram.nativeapp.group.MESSAGES"
    private const val GROUP_CALLS = "com.flopram.nativeapp.group.CALLS"

    private const val SUMMARY_NOTIFICATION_ID = 1
    private const val SESSION_NOTIFICATION_ID = 2
    private const val TEST_NOTIFICATION_ID = 3
    private const val REPLY_FAILURE_NOTIFICATION_ID = 4
    private const val FOREGROUND_NOTIFICATION_ID = 5

    private const val DEDUPE_PREFS = "flopram_notification_dedupe"
    private const val DEDUPE_KEY = "recent_message_ids"
    private const val DEDUPE_LIMIT = 200

    private data class MessageSnapshot(val chatName: String, val body: String)

    private data class ActiveCall(
        val notificationId: Int,
        val chatId: String,
        val callerId: String,
        val callId: String,
        val callerName: String
    )

    private val messageSnapshots = linkedMapOf<String, MessageSnapshot>()
    private var activeCall: ActiveCall? = null

    val foregroundNotificationId: Int get() = FOREGROUND_NOTIFICATION_ID

    fun createChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val messages = NotificationChannel(
            CHANNEL_MESSAGES,
            "Messages",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "New messages and mentions"
            enableVibration(true)
            setShowBadge(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
        }

        val calls = NotificationChannel(
            CHANNEL_CALLS,
            "Incoming calls",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Ringing and incoming call alerts"
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 700, 500, 700)
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val missed = NotificationChannel(
            CHANNEL_MISSED_CALLS,
            "Missed calls",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Calls you missed"
            enableVibration(true)
            setShowBadge(true)
        }

        val account = NotificationChannel(
            CHANNEL_ACCOUNT,
            "Account and delivery",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Session expiry and notification delivery problems"
            setShowBadge(false)
        }

        val service = NotificationChannel(
            CHANNEL_SERVICE,
            "Background connection",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps message delivery connected while Flopram is closed"
            setShowBadge(false)
            setSound(null, null)
        }

        manager.createNotificationChannels(listOf(messages, calls, missed, account, service))
    }

    /**
     * @return true when a notification was actually posted.
     */
    @Synchronized
    fun showMessage(context: Context, payload: JSONObject): Boolean {
        if (!NotificationPreferences.messagesEnabled(context)) return false
        // 4.4.5 — Groups toggle (web parity): group messages can be silenced
        // while 1-1 messages still notify.
        if (payload.optBoolean("isGroup", false) && !NotificationPreferences.groupsEnabled(context)) return false
        if (!areNotificationsEnabled(context)) return false

        val chatId = payload.optString("chatId")
        if (chatId.isBlank()) return false
        val message = payload.optJSONObject("message") ?: JSONObject()
        val messageId = message.optString("id").takeIf { it.isNotBlank() }
            ?: "${message.optString("createdAt")}:${message.optString("text")}"
        if (messageId.isBlank() || !claimMessage(context, messageId)) return false

        val senderName = message.optJSONObject("sender")
            ?.optString("username")
            ?.takeIf { it.isNotBlank() && it != "null" }
            ?: "Someone"
        val chatName = payload.optString("chatName")
            .takeIf { it.isNotBlank() && it != "Chat" }
            ?: senderName
        val isGroup = payload.optBoolean("isGroup", false)
        val rawBody = messageBody(message)
        val mode = NotificationPreferences.previewMode(context)

        val title = when (mode) {
            NotificationPreviewMode.FULL -> if (isGroup) chatName else senderName
            NotificationPreviewMode.SENDER_ONLY -> if (isGroup) chatName else "New message"
            NotificationPreviewMode.HIDDEN -> "Flopram"
        }
        val body = when (mode) {
            NotificationPreviewMode.FULL -> if (isGroup) "$senderName: $rawBody" else rawBody
            NotificationPreviewMode.SENDER_ONLY -> if (isGroup) "$senderName sent a message" else "New message"
            NotificationPreviewMode.HIDDEN -> "New message"
        }
        val mentionPrefix = if (mode == NotificationPreviewMode.FULL && payload.optBoolean("isMentioned")) {
            "Mentioned you · "
        } else {
            ""
        }

        val notificationId = chatNotificationId(chatId)
        val notificationBuilder = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle(title)
            .setContentText(mentionPrefix + body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(mentionPrefix + body))
            .setContentIntent(contentIntent(context, chatId, chatName, notificationId))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            // 4.4.5 — banner mode (web parity): NEVER posts silently (stays in
            // the shade, no heads-up); APP_OPEN only raises a banner while the
            // app is in the foreground; ALWAYS behaves as before.
            .setPriority(
                when (NotificationPreferences.bannerMode(context)) {
                    NotificationBannerMode.NEVER -> NotificationCompat.PRIORITY_LOW
                    NotificationBannerMode.APP_OPEN ->
                        if (AppVisibility.foreground) {
                            if (payload.optString("priority") == "high") NotificationCompat.PRIORITY_HIGH
                            else NotificationCompat.PRIORITY_DEFAULT
                        } else NotificationCompat.PRIORITY_LOW
                    NotificationBannerMode.ALWAYS ->
                        if (payload.optString("priority") == "high") {
                            NotificationCompat.PRIORITY_HIGH
                        } else {
                            NotificationCompat.PRIORITY_DEFAULT
                        }
                }
            )
            .setGroup(GROUP_MESSAGES)
            .setColor(Color.rgb(57, 133, 255))
            .setAutoCancel(true)
            .setWhen(System.currentTimeMillis())
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .addAction(replyAction(context, chatId, chatName, notificationId))
            .addAction(markReadAction(context, chatId, notificationId))
        val notification = notificationBuilder.build()

        messageSnapshots[chatId] = MessageSnapshot(
            chatName = when (mode) {
                NotificationPreviewMode.FULL -> chatName
                NotificationPreviewMode.SENDER_ONLY -> if (isGroup) chatName else senderName
                NotificationPreviewMode.HIDDEN -> "Flopram"
            },
            body = body
        )

        val posted = runCatching {
            NotificationManagerCompat.from(context).notify(notificationId, notification)
            true
        }.getOrDefault(false)
        if (posted) {
            refreshSummary(context)
            val avatarUrl = message.optJSONObject("sender")
                ?.optString("avatar")
                ?.takeIf { it.isNotBlank() && it != "null" }
            if (avatarUrl != null) {
                // Load the sender photo off the socket thread, then update the
                // same notification so slow image fetches never delay delivery.
                Thread {
                    runCatching {
                        val connection = URL(absoluteMediaUrl(avatarUrl)).openConnection().apply {
                            connectTimeout = 4_000
                            readTimeout = 4_000
                        }
                        val senderBitmap = connection.getInputStream().use { BitmapFactory.decodeStream(it) }
                        if (senderBitmap != null) {
                            // Match the familiar chat-notification treatment:
                            // sender photo as the main avatar, with Flopram's
                            // brand mark overlaid as a small corner badge.
                            notificationBuilder.setLargeIcon(
                                senderNotificationAvatar(context.applicationContext, senderBitmap)
                            )
                            NotificationManagerCompat.from(context).notify(notificationId, notificationBuilder.build())
                        }
                    }
                }.start()
            }
        }
        return posted
    }

    @Synchronized
    fun showIncomingCall(context: Context, payload: JSONObject) {
        if (!NotificationPreferences.callsEnabled(context)) return
        if (!areNotificationsEnabled(context)) return

        val callId = payload.optString("callId")
        val chatId = payload.optString("chatId")
        val callerId = payload.optString("callerId")
        val callerName = payload.optString("callerName").ifBlank { "Someone" }
        val isVideo = payload.optString("type") == "video"
        val notificationId = callNotificationId(if (callId.isNotBlank()) callId else "$callerId:$chatId")

        activeCall?.let { previous ->
            NotificationManagerCompat.from(context).cancel(previous.notificationId)
        }

        val declineIntent = Intent(context, NotificationActionReceiver::class.java).apply {
            action = ACTION_DECLINE_CALL
            putExtra(EXTRA_CALL_ID, callId)
            putExtra(EXTRA_CHAT_ID, chatId)
            putExtra(EXTRA_CALLER_ID, callerId)
            putExtra(EXTRA_NOTIFICATION_ID, notificationId)
        }
        val declinePending = PendingIntent.getBroadcast(
            context,
            (notificationId + 1) and 0x00FFFFFF,
            declineIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val answerPending = callActivityPending(context, payload, autoAnswer = true, notificationId + 2)
        val openPending = callActivityPending(context, payload, autoAnswer = false, notificationId + 3)

        val notification = NotificationCompat.Builder(context, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle(callerName)
            .setContentText(if (isVideo) "Incoming video call" else "Incoming voice call")
            .setContentIntent(openPending)
            .setFullScreenIntent(openPending, true)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setGroup(GROUP_CALLS)
            .setColor(Color.rgb(40, 201, 148))
            .setOngoing(true)
            .setAutoCancel(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setTimeoutAfter(90_000)
            .addAction(R.drawable.ic_flopram_notification, "Answer", answerPending)
            .addAction(R.drawable.ic_flopram_notification, "Decline", declinePending)
            .build()

        activeCall = ActiveCall(notificationId, chatId, callerId, callId, callerName)
        runCatching { NotificationManagerCompat.from(context).notify(notificationId, notification) }
    }

    private fun callActivityPending(
        context: Context,
        payload: JSONObject,
        autoAnswer: Boolean,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_INCOMING_CALL, true)
            putExtra(EXTRA_AUTO_ANSWER, autoAnswer)
            putExtra(EXTRA_CALL_ID, payload.optString("callId"))
            putExtra(EXTRA_CHAT_ID, payload.optString("chatId"))
            putExtra(EXTRA_CALLER_ID, payload.optString("callerId"))
            putExtra(EXTRA_CALLER_NAME, payload.optString("callerName"))
            putExtra(EXTRA_CALLER_AVATAR, payload.optString("callerAvatar"))
            putExtra(EXTRA_CALL_TYPE, payload.optString("type"))
            payload.optJSONObject("signalData")?.let {
                putExtra(EXTRA_SIGNAL_DATA, it.toString())
            }
        }
        return PendingIntent.getActivity(
            context,
            requestCode and 0x00FFFFFF,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    @Synchronized
    fun showMissedCall(context: Context, payload: JSONObject) {
        if (!NotificationPreferences.callsEnabled(context)) return
        if (!areNotificationsEnabled(context)) return

        val callId = payload.optString("callId")
        val chatId = payload.optString("chatId")
        val callerName = payload.optString("callerName").ifBlank { "Someone" }
        val isVideo = payload.optString("type") == "video"
        val notificationId = callNotificationId("missed:${callId.ifBlank { chatId + callerName }}")

        if (callId.isNotBlank() && activeCall?.callId == callId) {
            activeCall?.let { NotificationManagerCompat.from(context).cancel(it.notificationId) }
            activeCall = null
        }

        val notification = NotificationCompat.Builder(context, CHANNEL_MISSED_CALLS)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Missed call from $callerName")
            .setContentText(if (isVideo) "Video call · Tap to call back" else "Voice call · Tap to call back")
            .setContentIntent(contentIntent(context, chatId, callerName, notificationId))
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setGroup(GROUP_CALLS)
            .setColor(Color.rgb(255, 73, 101))
            .setAutoCancel(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(notificationId, notification) }
    }

    @Synchronized
    fun cancelActiveCall(context: Context, callerId: String? = null) {
        val call = activeCall ?: return
        if (callerId != null && call.callerId != callerId) return
        runCatching { NotificationManagerCompat.from(context).cancel(call.notificationId) }
        activeCall = null
    }

    @Synchronized
    fun cancelActiveCallByNotification(context: Context, notificationId: Int) {
        if (activeCall?.notificationId != notificationId) return
        runCatching { NotificationManagerCompat.from(context).cancel(notificationId) }
        activeCall = null
    }

    @Synchronized
    fun cancelChat(context: Context, chatId: String) {
        runCatching { NotificationManagerCompat.from(context).cancel(chatNotificationId(chatId)) }
        messageSnapshots.remove(chatId)
        refreshSummary(context)
    }

    @Synchronized
    fun cancelMessageNotifications(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        messageSnapshots.keys.toList().forEach { chatId ->
            runCatching { manager.cancel(chatNotificationId(chatId)) }
        }
        messageSnapshots.clear()
        runCatching { manager.cancel(SUMMARY_NOTIFICATION_ID) }
    }

    fun showSessionExpired(context: Context) {
        if (!areNotificationsEnabled(context)) return
        val notification = NotificationCompat.Builder(context, CHANNEL_ACCOUNT)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Flopram needs you to sign in again")
            .setContentText("Background message delivery has stopped because this session ended.")
            .setContentIntent(openAppIntent(context, SESSION_NOTIFICATION_ID))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(SESSION_NOTIFICATION_ID, notification) }
    }

    fun showReplyFailure(context: Context, chatId: String, title: String) {
        if (!areNotificationsEnabled(context)) return
        val notification = NotificationCompat.Builder(context, CHANNEL_ACCOUNT)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Reply not sent")
            .setContentText("Open the conversation to try again. The message is still in your chat draft.")
            .setContentIntent(contentIntent(context, chatId, title, REPLY_FAILURE_NOTIFICATION_ID))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        runCatching {
            NotificationManagerCompat.from(context).notify(REPLY_FAILURE_NOTIFICATION_ID, notification)
        }
    }

    fun showTestNotification(context: Context) {
        createChannels(context)
        val notification = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Notifications are working")
            .setContentText("Message alerts from Flopram will appear like this.")
            .setContentIntent(openAppIntent(context, TEST_NOTIFICATION_ID))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(TEST_NOTIFICATION_ID, notification) }
    }

    fun showSystemNotice(context: Context, title: String, body: String, noticeType: String) {
        createChannels(context)
        if (!areNotificationsEnabled(context)) return
        val safeTitle = title.take(120).ifBlank { "Flopram" }
        val safeBody = body.take(1200)
        val noticeKey = "$noticeType:$safeTitle:$safeBody"
        val id = 200_000_000 + (noticeKey.hashCode() and 0x0FFFFFFF)
        val notification = NotificationCompat.Builder(context, CHANNEL_ACCOUNT)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setStyle(NotificationCompat.BigTextStyle().bigText(safeBody))
            .setContentIntent(openAppIntent(context, id))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(id, notification) }
    }

    fun areNotificationsEnabled(context: Context): Boolean =
        NotificationManagerCompat.from(context).areNotificationsEnabled()

    private fun messageBody(message: JSONObject): String {
        val text = message.optString("text")
        if (text.isNotBlank() && text != "null") return text
        return when (message.optString("type")) {
            "image" -> "Photo"
            "video" -> "Video"
            "audio" -> "Voice note"
            "file" -> "Attachment"
            "location" -> "Location"
            "contact" -> "Contact"
            else -> "New message"
        }
    }

    @Synchronized
    private fun senderNotificationAvatar(context: Context, source: Bitmap): Bitmap {
        val size = 144
        val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val photoPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val circle = Path().apply { addCircle(size / 2f, size / 2f, size / 2f, Path.Direction.CW) }
        canvas.save()
        canvas.clipPath(circle)
        val crop = minOf(source.width, source.height)
        val left = (source.width - crop) / 2
        val top = (source.height - crop) / 2
        canvas.drawBitmap(source, Rect(left, top, left + crop, top + crop), RectF(0f, 0f, size.toFloat(), size.toFloat()), photoPaint)
        canvas.restore()

        val badgeRadius = 34f
        val badgeCenterX = size - badgeRadius
        val badgeCenterY = size - badgeRadius
        val badgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
        canvas.drawCircle(badgeCenterX, badgeCenterY, badgeRadius, badgePaint)

        val logo = BitmapFactory.decodeResource(context.resources, R.drawable.flopram_logo)
        if (logo != null) {
            val inset = 7f
            val logoBounds = RectF(
                badgeCenterX - badgeRadius + inset,
                badgeCenterY - badgeRadius + inset,
                badgeCenterX + badgeRadius - inset,
                badgeCenterY + badgeRadius - inset
            )
            canvas.drawBitmap(logo, null, logoBounds, photoPaint)
            if (!logo.isRecycled) logo.recycle()
        }
        if (source !== output && !source.isRecycled) source.recycle()
        return output
    }

    private fun refreshSummary(context: Context) {
        if (messageSnapshots.size < 2) {
            runCatching { NotificationManagerCompat.from(context).cancel(SUMMARY_NOTIFICATION_ID) }
            return
        }
        val style = NotificationCompat.InboxStyle().setBigContentTitle("${messageSnapshots.size} conversations")
        messageSnapshots.values.toList().takeLast(6).forEach { snapshot ->
            style.addLine("${snapshot.chatName}: ${snapshot.body}")
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Flopram")
            .setContentText("${messageSnapshots.size} conversations with new messages")
            .setStyle(style)
            .setGroup(GROUP_MESSAGES)
            .setGroupSummary(true)
            .setContentIntent(openAppIntent(context, SUMMARY_NOTIFICATION_ID))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .build()
        runCatching {
            NotificationManagerCompat.from(context).notify(SUMMARY_NOTIFICATION_ID, notification)
        }
    }

    private fun replyAction(
        context: Context,
        chatId: String,
        chatTitle: String,
        notificationId: Int
    ): NotificationCompat.Action {
        val intent = Intent(context, NotificationActionReceiver::class.java).apply {
            action = ACTION_REPLY
            putExtra(EXTRA_CHAT_ID, chatId)
            putExtra(EXTRA_CHAT_TITLE, chatTitle)
            putExtra(EXTRA_NOTIFICATION_ID, notificationId)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            (notificationId + 2) and 0x00FFFFFF,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
        val remoteInput = RemoteInput.Builder(EXTRA_REPLY_TEXT)
            .setLabel("Reply")
            .build()
        return NotificationCompat.Action.Builder(
            R.drawable.ic_flopram_notification,
            "Reply",
            pending
        ).addRemoteInput(remoteInput).setAllowGeneratedReplies(true).build()
    }

    private fun markReadAction(
        context: Context,
        chatId: String,
        notificationId: Int
    ): NotificationCompat.Action {
        val intent = Intent(context, NotificationActionReceiver::class.java).apply {
            action = ACTION_MARK_READ
            putExtra(EXTRA_CHAT_ID, chatId)
            putExtra(EXTRA_NOTIFICATION_ID, notificationId)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            (notificationId + 3) and 0x00FFFFFF,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Action.Builder(
            R.drawable.ic_flopram_notification,
            "Mark read",
            pending
        ).build()
    }

    private fun contentIntent(
        context: Context,
        chatId: String,
        chatTitle: String,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_CHAT_ID, chatId)
            putExtra(EXTRA_CHAT_TITLE, chatTitle)
        }
        return PendingIntent.getActivity(
            context,
            requestCode and 0x00FFFFFF,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun openAppIntent(context: Context, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode and 0x00FFFFFF,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun chatNotificationId(chatId: String): Int =
        1_000_000 + (chatId.hashCode() and 0x0FFFFFFF)

    private fun callNotificationId(key: String): Int =
        400_000_000 + (key.hashCode() and 0x0FFFFFFF)

    @Synchronized
    private fun claimMessage(context: Context, messageId: String): Boolean {
        val prefs = context.getSharedPreferences(DEDUPE_PREFS, Context.MODE_PRIVATE)
        val recent = runCatching {
            val stored = JSONArray(prefs.getString(DEDUPE_KEY, "[]").orEmpty())
            MutableList(stored.length()) { index -> stored.optString(index) }
        }.getOrElse { mutableListOf() }
        if (recent.any { it == messageId }) return false
        recent.add(messageId.take(200))
        while (recent.size > DEDUPE_LIMIT) recent.removeAt(0)
        prefs.edit().putString(DEDUPE_KEY, JSONArray(recent).toString()).apply()
        return true
    }
}
