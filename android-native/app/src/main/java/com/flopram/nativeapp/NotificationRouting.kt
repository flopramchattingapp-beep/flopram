package com.flopram.nativeapp

import android.content.Context
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject

/**
 * Small process-wide bridges between the background notification service and
 * the Compose UI. The service and the activity share one process, so these
 * flows avoid an extra database/polling round-trip for foreground updates.
 */
internal object AppEvents {
    val messages = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    val calls = MutableSharedFlow<JSONObject>(extraBufferCapacity = 32)
}

internal object AppVisibility {
    @Volatile
    var foreground: Boolean = false

    @Volatile
    var activeChatId: String? = null
}

internal object NotificationServiceStatus {
    val running = MutableStateFlow(false)
    val connected = MutableStateFlow(false)
}

internal data class OpenChatRequest(val chatId: String, val title: String)

internal object AppNavigation {
    /** Set from the notification's content intent and consumed by the UI. */
    val openChat = MutableStateFlow<OpenChatRequest?>(null)
}

internal enum class NotificationPreviewMode(val label: String) {
    FULL("Full"),
    SENDER_ONLY("Sender only"),
    HIDDEN("Hidden")
}

/**
 * Notification preferences are deliberately device-local: they describe what
 * this phone should reveal on its lock screen, not a server-wide account
 * setting.
 */
internal object NotificationPreferences {
    private const val PREFS = "flopram_notification_settings"
    private const val KEY_MESSAGES = "messages_enabled"
    private const val KEY_CALLS = "calls_enabled"
    private const val KEY_PREVIEW = "preview_mode"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun messagesEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_MESSAGES, true)

    fun callsEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_CALLS, true)

    fun setMessagesEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MESSAGES, enabled).apply()
    }

    fun setCallsEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_CALLS, enabled).apply()
    }

    fun previewMode(context: Context): NotificationPreviewMode {
        val stored = prefs(context).getString(KEY_PREVIEW, NotificationPreviewMode.FULL.name)
        return NotificationPreviewMode.entries.firstOrNull { it.name == stored } ?: NotificationPreviewMode.FULL
    }

    fun setPreviewMode(context: Context, mode: NotificationPreviewMode) {
        prefs(context).edit().putString(KEY_PREVIEW, mode.name).apply()
    }

    fun backgroundDeliveryEnabled(context: Context): Boolean = messagesEnabled(context) || callsEnabled(context)
}
