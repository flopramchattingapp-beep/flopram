package com.flopram.nativeapp

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import io.socket.client.IO
import io.socket.client.Socket
import io.socket.emitter.Emitter
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Keeps an authenticated Socket.IO connection open while the app is not in
 * the foreground and turns server events into native notifications.
 *
 * This foreground Socket.IO service supplements FCM with realtime presence,
 * typing, call signalling and live synchronization while Android allows it to run.
 * FCM is the independent notification wake-up path when this process is absent;
 * its device token is registered by NativeFcmRegistration after session restore.
 * Android still blocks delivery to an app the user explicitly force-stopped until
 * the user launches it again, and no push mechanism can deliver while the device
 * has no network connection.
 */
class FlopramNotificationService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private val replyExecutor = Executors.newSingleThreadExecutor()
    private val httpClient = NativeNetwork.clientBuilder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private var socket: Socket? = null
    private var reconnectAttempt = 0
    private var stopped = false
    private var foregroundStarted = false

    private val reconnectRunnable = Runnable { connect() }

    override fun onCreate() {
        super.onCreate()
        instance = this
        NotificationServiceStatus.running.value = true
        FlopramNotifications.createChannels(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (readToken().isNullOrBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        startAsForeground()
        if (intent?.action == ACTION_REFRESH) {
            reconnectAttempt = 0
            connect()
        } else if (socket == null) {
            connect()
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTaskRemoved(rootIntent: Intent?) {
        // START_STICKY plus remoteMessaging is the supported way to keep
        // delivery alive after the task is swiped away.
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        stopped = true
        handler.removeCallbacksAndMessages(null)
        disconnectSocket()
        replyExecutor.shutdownNow()
        NotificationServiceStatus.connected.value = false
        NotificationServiceStatus.running.value = false
        instance = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        }
        super.onDestroy()
    }

    private fun startAsForeground() {
        if (foregroundStarted) return
        val notification = buildServiceNotification(connected = false)
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                FlopramNotifications.foregroundNotificationId,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
            )
        } else {
            startForeground(FlopramNotifications.foregroundNotificationId, notification)
        }
        foregroundStarted = true
    }

    private fun connect() {
        if (stopped) return
        handler.removeCallbacks(reconnectRunnable)
        disconnectSocket()

        val token = readToken()
        if (token.isNullOrBlank()) {
            FlopramNotifications.showSessionExpired(this)
            stopSelf()
            return
        }

        val socketClient = NativeNetwork.clientBuilder().build()
        val options = IO.Options().apply {
            callFactory = socketClient
            webSocketFactory = socketClient
            reconnection = false
            timeout = 20_000
            auth = mapOf(
                "token" to token,
                "client" to "android",
                "background" to "true"
            )
        }
        val newSocket = try {
            IO.socket(BuildConfig.SOCKET_BASE_URL, options)
        } catch (error: Exception) {
            Log.w(TAG, "Could not create messaging socket", error)
            scheduleReconnect()
            return
        }

        newSocket.on(Socket.EVENT_CONNECT, Emitter.Listener {
            reconnectAttempt = 0
            NotificationServiceStatus.connected.value = true
            updateServiceNotification(connected = true)
            syncMissedNotifications()
        })
        newSocket.on(Socket.EVENT_DISCONNECT, Emitter.Listener {
            NotificationServiceStatus.connected.value = false
            updateServiceNotification(connected = false)
            scheduleReconnect()
        })
        newSocket.on(Socket.EVENT_CONNECT_ERROR, Emitter.Listener { args ->
            val detail = args.firstOrNull()?.toString().orEmpty()
            Log.w(TAG, "Messaging socket connection failed: $detail")
            NotificationServiceStatus.connected.value = false
            updateServiceNotification(connected = false)
            if (isAuthenticationFailure(detail)) {
                FlopramNotifications.showSessionExpired(this)
                stopped = true
                stopSelf()
            } else {
                scheduleReconnect()
            }
        })

        newSocket.on("notification", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            handleMessageNotification(payload)
        })
        newSocket.on("typing:start", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            payload.put("event", "start")
            AppEvents.typing.tryEmit(payload)
        })
        newSocket.on("typing:stop", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            payload.put("event", "stop")
            AppEvents.typing.tryEmit(payload)
        })
        newSocket.on("user-online", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            payload.put("online", true)
            AppEvents.presence.tryEmit(payload)
        })
        newSocket.on("user-offline", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            payload.put("online", false)
            AppEvents.presence.tryEmit(payload)
        })
        newSocket.on("messages-read", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.messageReads.tryEmit(payload)
        })
        newSocket.on("messages:read:ack", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.messageReads.tryEmit(payload)
        })
        newSocket.on("message:edited", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.chatChanges.tryEmit(payload.put("change", "edited"))
        })
        newSocket.on("message-deleted", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.chatChanges.tryEmit(payload.put("change", "deleted"))
        })
        newSocket.on("message-pinned", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.chatChanges.tryEmit(payload.put("change", "pinned"))
        })

        newSocket.on("message-delivered", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.delivered.tryEmit(payload)
        })

        newSocket.on("incoming-call", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            if (FlopramCallManager.declineIncomingIfDisabled(this, payload)) {
                return@Listener
            }
            if (AppVisibility.foreground && FlopramCallManager.handleIncomingFromService(payload)) {
                return@Listener
            }
            AppEvents.calls.tryEmit(payload)
            FlopramNotifications.showIncomingCall(this, payload)
        })
        newSocket.on("call-ended", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.calls.tryEmit(payload)
            FlopramCallManager.handleEndedFromService(payload)
            FlopramNotifications.cancelActiveCall(this, payload.optString("userId").ifBlank { null })
        })
        newSocket.on("call-missed", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            AppEvents.calls.tryEmit(payload)
            FlopramCallManager.handleMissedFromService(payload)
            if (!AppVisibility.foreground) {
                FlopramNotifications.showMissedCall(this, payload)
            }
        })

        socket = newSocket
        newSocket.connect()
    }

    private fun disconnectSocket() {
        val current = socket
        socket = null
        if (current != null) {
            runCatching { current.off() }
            runCatching { current.disconnect() }
        }
    }

    private fun scheduleReconnect() {
        if (stopped) return
        handler.removeCallbacks(reconnectRunnable)
        val exponent = reconnectAttempt.coerceAtMost(4)
        val delay = minOf(30_000L, 2_000L * (1L shl exponent))
        reconnectAttempt += 1
        handler.postDelayed(reconnectRunnable, delay)
    }

    private fun syncMissedNotifications() {
        replyExecutor.execute {
            val token = readToken() ?: return@execute
            runCatching {
                val profileRequest = Request.Builder()
                    .url(BuildConfig.API_BASE_URL + "auth/me")
                    .header("Authorization", "Bearer $token")
                    .header("X-Device-Type", "mobile")
                    .get().build()
                val userId = httpClient.newCall(profileRequest).execute().use { response ->
                    if (!response.isSuccessful) return@execute
                    JSONObject(response.body?.string().orEmpty()).optString("id")
                }
                if (userId.isBlank()) return@execute

                val chatsRequest = Request.Builder()
                    .url(BuildConfig.API_BASE_URL + "chats/")
                    .header("Authorization", "Bearer $token")
                    .header("X-Device-Type", "mobile")
                    .get().build()
                httpClient.newCall(chatsRequest).execute().use { response ->
                    if (!response.isSuccessful) return@execute
                    val chats = JSONArray(response.body?.string().orEmpty())
                    for (index in 0 until chats.length()) {
                        val chat = chats.optJSONObject(index) ?: continue
                        val lastMessage = chat.optJSONObject("lastMessage") ?: continue
                        val senderId = lastMessage.optString("senderId")
                        if (senderId.isBlank() || senderId == userId) continue

                        val readBy = lastMessage.opt("readBy")
                        val readers = when (readBy) {
                            is JSONArray -> readBy
                            is String -> runCatching { JSONArray(readBy) }.getOrElse { JSONArray() }
                            else -> JSONArray()
                        }
                        if ((0 until readers.length()).any { readers.optString(it) == userId }) continue

                        val members = chat.optJSONArray("members") ?: JSONArray()
                        var senderName = "Someone"
                        var senderAvatar: String? = null
                        for (memberIndex in 0 until members.length()) {
                            val member = members.optJSONObject(memberIndex) ?: continue
                            if (member.optString("id") == senderId) {
                                senderName = member.optString("username").ifBlank { senderName }
                                senderAvatar = member.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                                break
                            }
                        }
                        val sender = JSONObject()
                            .put("id", senderId)
                            .put("username", senderName)
                            .put("avatar", senderAvatar ?: JSONObject.NULL)
                        val message = JSONObject(lastMessage.toString()).put("sender", sender)
                        FlopramNotifications.showMessage(
                            this,
                            JSONObject()
                                .put("chatId", chat.optString("id"))
                                .put("chatName", chat.optString("name").ifBlank { senderName })
                                .put("isGroup", chat.optBoolean("isGroup"))
                                .put("message", message)
                        )
                    }
                }
            }.onFailure { error ->
                Log.w(TAG, "Could not sync unread messages after reconnect", error)
            }
        }
    }

    private fun handleMessageNotification(payload: JSONObject) {
        AppEvents.messages.tryEmit(payload)
        val chatId = payload.optString("chatId")
        if (AppVisibility.foreground && AppVisibility.activeChatId == chatId) {
            // The conversation is on screen: the message flow updates it and
            // the recipient has effectively read it, so do not buzz.
            markRead(chatId)
            // 4.4.6 Phase 3 — delivered ack for the live receipt path (the
            // REST PUT in MainActivity covers chat-open / poll; this covers
            // a message arriving while the chat is already open).
            markDelivered(chatId)
            return
        }
        FlopramNotifications.showMessage(this, payload)
    }

    private fun updateServiceNotification(connected: Boolean) {
        if (!foregroundStarted) return
        runCatching {
            val manager = androidx.core.app.NotificationManagerCompat.from(this)
            manager.notify(
                FlopramNotifications.foregroundNotificationId,
                buildServiceNotification(connected)
            )
        }
    }

    private fun buildServiceNotification(connected: Boolean): Notification {
        val openApp = PendingIntent.getActivity(
            this,
            41,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, FlopramNotifications.CHANNEL_SERVICE)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle(if (connected) "Flopram is connected" else "Connecting to Flopram…")
            .setContentText(
                if (connected) {
                    "Messages and calls will arrive here."
                } else {
                    "Retrying in the background."
                }
            )
            .setContentIntent(openApp)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun deliverReply(chatId: String, text: String, chatTitle: String) {
        replyExecutor.execute {
            val token = readToken()
            if (token.isNullOrBlank()) {
                FlopramNotifications.showReplyFailure(this, chatId, chatTitle)
                return@execute
            }
            val success = runCatching {
                val body = JSONObject()
                    .put("text", text)
                    .put("type", "text")
                    .toString()
                    .toRequestBody("application/json".toMediaType())
                val request = Request.Builder()
                    .url(BuildConfig.API_BASE_URL + "messages/" + chatId)
                    .header("Authorization", "Bearer $token")
                    .header("X-Device-Type", "mobile")
                    .post(body)
                    .build()
                httpClient.newCall(request).execute().use { response -> response.isSuccessful }
            }.getOrDefault(false)

            if (success) {
                markRead(chatId)
                FlopramNotifications.cancelChat(this, chatId)
            } else {
                FlopramNotifications.showReplyFailure(this, chatId, chatTitle)
            }
        }
    }

    private fun markRead(chatId: String) {
        runCatching {
            socket?.emit("messages:read", JSONObject().put("chatId", chatId))
        }
    }

    /**
     * 4.4.6 Phase 3 — socket twin of PUT /api/messages/delivered/:chatId
     * (server Phase 5, sockets/index.ts "messages:delivered"): backfills
     * deliveredTo for messages sent while this user was offline, so the
     * sender's tick moves 1 → 2 without waiting for a read. No-op when the
     * socket is down — the REST call in MainActivity is the reliable path.
     */
    private fun markDelivered(chatId: String) {
        runCatching {
            socket?.emit("messages:delivered", JSONObject().put("chatId", chatId))
        }
    }

    private fun declineCall(chatId: String, callerId: String, callId: String) {
        runCatching {
            socket?.emit(
                "decline-call",
                JSONObject()
                    .put("chatId", chatId)
                    .put("callerId", callerId)
                    .put("callId", callId)
            )
        }
    }

    private fun readToken(): String? = runCatching {
        secureSessionPreferences(this).getString("access_token", null)
    }.getOrNull()

    private fun isAuthenticationFailure(detail: String): Boolean {
        val text = detail.lowercase()
        return text.contains("invalid token") ||
            text.contains("authentication required") ||
            text.contains("session revoked") ||
            text.contains("server misconfigured")
    }

    companion object {
        private const val TAG = "FlopramNotification"
        private const val ACTION_START = "com.flopram.nativeapp.action.START_NOTIFICATIONS"
        private const val ACTION_REFRESH = "com.flopram.nativeapp.action.REFRESH_NOTIFICATIONS"
        private const val ACTION_STOP = "com.flopram.nativeapp.action.STOP_NOTIFICATIONS"

        @Volatile
        private var instance: FlopramNotificationService? = null

        fun start(context: Context, forceReconnect: Boolean = false) {
            val token = runCatching {
                secureSessionPreferences(context).getString("access_token", null)
            }.getOrNull()
            if (token.isNullOrBlank()) return
            val intent = Intent(context, FlopramNotificationService::class.java).apply {
                action = if (forceReconnect) ACTION_REFRESH else ACTION_START
            }
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }

        fun stop(context: Context) {
            runCatching { context.stopService(Intent(context, FlopramNotificationService::class.java)) }
        }

        /**
         * @return false when the service is not alive, so the receiver can
         * fall back to its own short-lived send.
         */
        fun sendReply(context: Context, chatId: String, text: String, chatTitle: String): Boolean {
            val service = instance ?: return false
            service.deliverReply(chatId, text, chatTitle)
            return true
        }

        fun updateTyping(chatId: String, username: String, active: Boolean, recording: Boolean = false) {
            val current = instance?.socket ?: return
            if (!current.connected()) return
            val payload = JSONObject().put("chatId", chatId)
            if (active) {
                payload.put("username", username).put("isRecording", recording)
                current.emit("typing:start", payload)
            } else {
                current.emit("typing:stop", payload)
            }
        }

        fun markRead(chatId: String) {
            instance?.markRead(chatId)
        }

        fun markDelivered(chatId: String) {
            instance?.markDelivered(chatId)
        }

        fun declineCall(chatId: String, callerId: String, callId: String) {
            instance?.declineCall(chatId, callerId, callId)
        }
    }
}
