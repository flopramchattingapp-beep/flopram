package com.flopram.nativeapp

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Handles notification actions without opening the activity.
 *
 * Inline replies are delivered through the notification service when it is
 * alive. The fallback keeps reply working if Android has already torn the
 * service down but the notification is still visible.
 */
class NotificationActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            FlopramNotifications.ACTION_REPLY -> handleReply(context, intent)
            FlopramNotifications.ACTION_MARK_READ -> handleMarkRead(context, intent)
            FlopramNotifications.ACTION_DECLINE_CALL -> handleDeclineCall(context, intent)
            FlopramNotifications.ACTION_END_CALL -> handleEndCall(context)
        }
    }

    private fun handleEndCall(context: Context) {
        FlopramCallManager.endFromNotification(context)
        FlopramNotifications.cancelActiveCall(context)
        FlopramCallService.stop(context)
    }

    private fun handleReply(context: Context, intent: Intent) {
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty()
        val chatTitle = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_TITLE).orEmpty()
        val text = RemoteInput.getResultsFromIntent(intent)
            ?.getCharSequence(FlopramNotifications.EXTRA_REPLY_TEXT)
            ?.toString()
            ?.trim()
            .orEmpty()
        if (chatId.isBlank() || text.isBlank()) return

        if (FlopramNotificationService.sendReply(context, chatId, text, chatTitle)) return

        val pendingResult = goAsync()
        Thread {
            try {
                if (sendNow(context, chatId, text)) {
                    FlopramNotificationService.markRead(chatId)
                    FlopramNotifications.cancelChat(context, chatId)
                } else {
                    FlopramNotifications.showReplyFailure(context, chatId, chatTitle)
                }
            } finally {
                pendingResult.finish()
            }
        }.start()
    }

    private fun handleMarkRead(context: Context, intent: Intent) {
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty()
        if (chatId.isNotBlank()) {
            FlopramNotificationService.markRead(chatId)
            FlopramNotifications.cancelChat(context, chatId)
        } else {
            val notificationId = intent.getIntExtra(FlopramNotifications.EXTRA_NOTIFICATION_ID, -1)
            if (notificationId != -1) {
                androidx.core.app.NotificationManagerCompat.from(context).cancel(notificationId)
            }
        }
    }

    private fun handleDeclineCall(context: Context, intent: Intent) {
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty()
        val callerId = intent.getStringExtra(FlopramNotifications.EXTRA_CALLER_ID).orEmpty()
        val callId = intent.getStringExtra(FlopramNotifications.EXTRA_CALL_ID).orEmpty()
        val notificationId = intent.getIntExtra(FlopramNotifications.EXTRA_NOTIFICATION_ID, -1)

        if (chatId.isNotBlank() && callerId.isNotBlank()) {
            FlopramNotificationService.declineCall(chatId, callerId, callId)
        }
        if (notificationId != -1) {
            FlopramNotifications.cancelActiveCallByNotification(context, notificationId)
        } else {
            FlopramNotifications.cancelActiveCall(context, callerId.ifBlank { null })
        }
    }

    private fun sendNow(context: Context, chatId: String, text: String): Boolean {
        val token = runCatching {
            secureSessionPreferences(context).getString("access_token", null)
        }.getOrNull() ?: return false

        val client = NativeNetwork.clientBuilder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .build()
        return runCatching {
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
            client.newCall(request).execute().use { response -> response.isSuccessful }
        }.getOrDefault(false)
    }
}
