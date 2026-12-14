package com.flopram.nativeapp

import android.content.Context
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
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
    val typing = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    val presence = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    val messageReads = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    val delivered = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    /** Message edits, deletes and pins that should refresh the open chat. */
    val chatChanges = MutableSharedFlow<JSONObject>(extraBufferCapacity = 32)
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
    /** 4.4.6 — content shared into Flopram from another app (ACTION_SEND);
     * consumed by the shell's ShareTargetSheet. Persists until the user
     * picks a target or dismisses it, so a share that arrives before
     * sign-in is not lost. */
    val pendingShare = MutableStateFlow<SharedContent?>(null)
    /** Destination supplied by an Android Sharesheet conversation shortcut. */
    val pendingShareChatId = MutableStateFlow<String?>(null)
}

internal enum class NotificationPreviewMode(val label: String) {
    FULL("Full"),
    SENDER_ONLY("Sender only"),
    HIDDEN("Hidden")
}

/** 4.4.5 — web parity: when the notification banner (heads-up popup) appears. */
internal enum class NotificationBannerMode(val label: String) {
    ALWAYS("Always"),
    APP_OPEN("Only when app is open"),
    NEVER("Never")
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
    private const val KEY_RINGTONE = "call_ringtone_enabled"
    private const val KEY_VIBRATE = "call_vibration_enabled"
    private const val KEY_BANNER = "banner_mode"
    private const val KEY_GROUPS = "groups_enabled"
    private const val KEY_STATUS = "status_enabled"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun messagesEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_MESSAGES, true)

    fun callsEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_CALLS, true)

    fun setMessagesEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MESSAGES, enabled).apply()
    }

    fun setCallsEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_CALLS, enabled).apply()
    }

    fun ringtoneEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_RINGTONE, true)

    fun setRingtoneEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_RINGTONE, enabled).apply()
    }

    fun vibrationEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_VIBRATE, true)

    fun setVibrationEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_VIBRATE, enabled).apply()
    }

    fun previewMode(context: Context): NotificationPreviewMode {
        val stored = prefs(context).getString(KEY_PREVIEW, NotificationPreviewMode.FULL.name)
        return NotificationPreviewMode.entries.firstOrNull { it.name == stored } ?: NotificationPreviewMode.FULL
    }

    fun setPreviewMode(context: Context, mode: NotificationPreviewMode) {
        prefs(context).edit().putString(KEY_PREVIEW, mode.name).apply()
    }

    /** 4.4.5 — banner mode (web parity). Default Always, matching prior behaviour. */
    fun bannerMode(context: Context): NotificationBannerMode {
        val stored = prefs(context).getString(KEY_BANNER, NotificationBannerMode.ALWAYS.name)
        return NotificationBannerMode.entries.firstOrNull { it.name == stored } ?: NotificationBannerMode.ALWAYS
    }

    fun setBannerMode(context: Context, mode: NotificationBannerMode) {
        prefs(context).edit().putString(KEY_BANNER, mode.name).apply()
    }

    /** 4.4.5 — group-message notifications. Honoured in FlopramNotifications.showMessage. */
    fun groupsEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_GROUPS, true)

    fun setGroupsEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_GROUPS, enabled).apply()
    }

    /**
     * 4.4.5 — status-update notifications. Stored for web parity; no status
     * notification is posted by the notification service today, so this
     * currently gates nothing — it is honoured by the status notifier when
     * one is added, rather than by a switch that silently does nothing.
     */
    fun statusEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_STATUS, true)

    fun setStatusEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_STATUS, enabled).apply()
    }

    fun backgroundDeliveryEnabled(context: Context): Boolean = messagesEnabled(context) || callsEnabled(context)
}


/** Device-local ringtone preview for the Calls settings screen. */
internal object NativeCallRingtonePreview {
    private val handler = Handler(Looper.getMainLooper())
    private var ringtone: Ringtone? = null
    private var vibrator: Vibrator? = null
    private val stopRunnable = Runnable { stop() }

    @Synchronized
    fun play(context: Context) {
        stop()
        if (NotificationPreferences.ringtoneEnabled(context)) {
            runCatching {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                if (uri != null) {
                    ringtone = RingtoneManager.getRingtone(context.applicationContext, uri)?.also { it.play() }
                }
            }
        }
        if (NotificationPreferences.vibrationEnabled(context)) {
            runCatching {
                val systemVibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (systemVibrator != null && systemVibrator.hasVibrator()) {
                    systemVibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 450, 250, 450), -1))
                    vibrator = systemVibrator
                }
            }
        }
        handler.postDelayed(stopRunnable, 2600L)
    }

    @Synchronized
    fun stop() {
        handler.removeCallbacks(stopRunnable)
        runCatching { ringtone?.stop() }
        ringtone = null
        runCatching { vibrator?.cancel() }
        vibrator = null
    }
}
