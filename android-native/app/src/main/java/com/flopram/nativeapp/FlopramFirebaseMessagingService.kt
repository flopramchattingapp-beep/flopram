package com.flopram.nativeapp

import android.content.Context
import android.util.Log
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * FCM is the wake-up/delivery path for Android when the app process is absent.
 * The existing Socket.IO foreground service remains responsible for realtime
 * sync and call signalling while Android allows it to run.
 */
class FlopramFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        NativeFcmRegistration.register(this, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val data = message.data
        val type = data["type"].orEmpty()
        if (type in setOf("update_available", "post", "status_post", "admin_announcement", "admin_communication")) {
            val fallbackTitle = when (type) {
                "update_available" -> "Flopram update available"
                "post", "status_post" -> "New Flopram post"
                else -> "Flopram announcement"
            }
            val title = data["title"].orEmpty().ifBlank { fallbackTitle }
            val body = data["body"].orEmpty().ifBlank {
                data["version"]?.let { "Version $it is ready to install." } ?: "Open Flopram to view the latest update."
            }
            FlopramNotifications.showSystemNotice(this, title, body, type)
            return
        }
        if (type == "incoming_call") {
            val callerName = data["callerName"] ?: data["senderName"] ?: "Someone"
            val payload = JSONObject()
                .put("callId", data["callId"].orEmpty())
                .put("chatId", data["chatId"].orEmpty())
                .put("callerId", data["callerId"].orEmpty())
                .put("callerName", callerName)
                .put("callerAvatar", data["senderAvatar"] ?: data["icon"] ?: "")
                .put("type", data["callType"] ?: "voice")
            data["signalData"]?.takeIf { it.isNotBlank() }?.let { raw ->
                runCatching { payload.put("signalData", JSONObject(raw)) }
            }
            if (payload.optString("callerId").isNotBlank() && payload.optJSONObject("signalData") != null) {
                FlopramNotifications.showIncomingCall(this, payload)
            } else {
                Log.w("FlopramFCM", "Incoming call push lacked caller identity or WebRTC offer")
            }
            return
        }
        if (type == "call") {
            val title = data["title"].orEmpty()
            val callerName = title.removePrefix("Missed call from ").ifBlank { "Someone" }
            val payload = JSONObject()
                .put("callId", data["callId"].orEmpty())
                .put("chatId", data["chatId"].orEmpty())
                .put("callerName", callerName)
                .put("callerAvatar", data["senderAvatar"] ?: data["icon"] ?: "")
                .put("type", data["callType"] ?: "voice")
            FlopramNotifications.showMissedCall(this, payload)
            return
        }

        val chatId = data["chatId"].orEmpty()
        if (chatId.isBlank()) return
        val title = data["title"].orEmpty().ifBlank { "Flopram" }
        val body = data["body"].orEmpty().ifBlank { "You have a new message" }
        val sender = JSONObject()
            .put("username", data["senderName"] ?: title)
            .put("avatar", data["senderAvatar"] ?: data["icon"] ?: "")
        val payload = JSONObject()
            .put("chatId", chatId)
            .put("chatName", data["chatName"] ?: title)
            .put("isGroup", data["isGroup"] == "true")
            .put("message", JSONObject().put("id", data["messageId"] ?: "").put("text", body).put("sender", sender))
            .put("priority", data["priority"] ?: "normal")
        FlopramNotifications.showMessage(this, payload)
    }

    companion object {
        private const val TAG = "FlopramFCM"
    }
}

/** Fetches and registers the current FCM token whenever a signed-in session exists. */
internal object NativeFcmRegistration {
    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    fun sync(context: Context) {
        FirebaseMessaging.getInstance().token
            .addOnSuccessListener { token -> register(context.applicationContext, token) }
            .addOnFailureListener { Log.w("FlopramFCM", "Could not obtain FCM token", it) }
    }

    fun register(context: Context, token: String) {
        if (token.isBlank()) return
        val app = context.applicationContext
        val preferences = runCatching { secureSessionPreferences(app) }.getOrNull() ?: return
        preferences.edit().putString("fcm_device_token", token).apply()
        val accessToken = preferences.getString("access_token", null) ?: return
        Thread {
            try {
                val body = JSONObject().put("token", token).toString()
                    .toRequestBody("application/json; charset=utf-8".toMediaType())
                val request = Request.Builder()
                    .url(BuildConfig.API_BASE_URL + "push/device")
                    .header("Authorization", "Bearer $accessToken")
                    .header("X-Device-Type", "mobile")
                    .post(body)
                    .build()
                client.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) {
                        Log.w("FlopramFCM", "Token registration failed: HTTP ${response.code}")
                    }
                }
            } catch (error: Exception) {
                Log.w("FlopramFCM", "Token registration failed", error)
            }
        }.start()
    }
}
