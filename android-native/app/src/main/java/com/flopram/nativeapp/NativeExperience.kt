package com.flopram.nativeapp

import android.content.Context
import android.graphics.Color as AndroidColor
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color

/**
 * Native product contracts for the Flopram Android experience.
 *
 * These types deliberately separate UI state from transport implementations.
 * A screen must not claim an action succeeded until its repository reports success.
 */
internal object FlopramPalette {
    // Canonical values from client/tailwind.config.ts + client/app/globals.css.
    var background by mutableStateOf(Color(0xFF04060D))
    var surface by mutableStateOf(Color(0xFF0A0F1C))
    var elevatedSurface by mutableStateOf(Color(0xFF0B1120))
    val surfaceElevated get() = elevatedSurface
    var card by mutableStateOf(Color(0xFF101A30))
    var brandDeep by mutableStateOf(Color(0xFF1F63E0))
    var brandHighlight by mutableStateOf(Color(0xFF5B93FF))
    var cyan by mutableStateOf(Color(0xFF22D3EE))
    var violet by mutableStateOf(Color(0xFF8B5CF6))
    var primary by mutableStateOf(Color(0xFF2F7BFF))
    var accent by mutableStateOf(Color(0xFF2F7BFF))
    var textPrimary by mutableStateOf(Color(0xFFF4F6FB))
    var textSecondary by mutableStateOf(Color(0x9EF4F6FB))
    var textTertiary by mutableStateOf(Color(0x61F4F6FB))
    var divider by mutableStateOf(Color(0x14FFFFFF))
    var danger by mutableStateOf(Color(0xFFEF4444))
    var success by mutableStateOf(Color(0xFF34D399))
    var warning by mutableStateOf(Color(0xFFF59E0B))

    /**
     * 4.4.6 Phase 4 — light theme. Swaps the surface/text tokens only;
     * primary/accent are the user's chosen accent and are never changed
     * here. Light values match phase4LightPalette() in
     * NativeExplorePhase4.kt — keep the two in sync.
     */
    fun applyTheme(light: Boolean) {
        if (light) {
            background = Color(0xFFF2F5FA)
            surface = Color(0xFFFFFFFF)
            elevatedSurface = Color(0xFFFFFFFF)
            card = Color(0xFFFFFFFF)
            textPrimary = Color(0xFF0B1220)
            textSecondary = Color(0xFF5B6472)
            textTertiary = Color(0xFF6B7280)
            divider = Color(0x1F0B1220)
            brandDeep = Color(0xFF1F63E0)
            brandHighlight = Color(0xFF2F7BFF)
            cyan = Color(0xFF0E7490)
            violet = Color(0xFF7C3AED)
            danger = Color(0xFFDC2626)
            success = Color(0xFF047857)
            warning = Color(0xFFB45309)
        } else {
            background = Color(0xFF04060D)
            surface = Color(0xFF0A0F1C)
            elevatedSurface = Color(0xFF0B1120)
            card = Color(0xFF101A30)
            textPrimary = Color(0xFFF4F6FB)
            textSecondary = Color(0x9EF4F6FB)
            textTertiary = Color(0x61F4F6FB)
            divider = Color(0x14FFFFFF)
            brandDeep = Color(0xFF1F63E0)
            brandHighlight = Color(0xFF5B93FF)
            cyan = Color(0xFF22D3EE)
            violet = Color(0xFF8B5CF6)
            danger = Color(0xFFEF4444)
            success = Color(0xFF34D399)
            warning = Color(0xFFF59E0B)
        }
    }
}

internal object NativeLauncherIconPreferences {
    data class Choice(val id: String, val label: String, val component: String, val description: String)
    val choices = listOf(
        Choice("classic", "Flopram Blue", "com.flopram.nativeapp.LauncherFlopram", "Original full Flopram logo"),
        Choice("minimal", "Flopram Purple", "com.flopram.nativeapp.LauncherFlopramMinimal", "Flopram logo in purple"),
        Choice("night", "Flopram Orange", "com.flopram.nativeapp.LauncherFlopramNight", "Flopram logo in orange")
    )
    private const val PREFS = "flopram_appearance"
    private const val KEY_ICON = "launcher_icon"
    fun selected(context: Context): String = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ICON, "classic") ?: "classic"
    fun select(context: Context, id: String) {
        val choice = choices.firstOrNull { it.id == id } ?: return
        val pm = context.packageManager
        // Enable the selected launcher alias before disabling the old one.
        // This prevents a brief state where the package has no enabled
        // LAUNCHER activity, which some OEM launchers interpret as removing
        // the app icon instead of replacing it.
        pm.setComponentEnabledSetting(
            android.content.ComponentName(context, choice.component),
            android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
            android.content.pm.PackageManager.DONT_KILL_APP
        )
        choices.filterNot { it.id == choice.id }.forEach { item ->
            pm.setComponentEnabledSetting(
                android.content.ComponentName(context, item.component),
                android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                android.content.pm.PackageManager.DONT_KILL_APP
            )
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ICON, id).apply()
    }
}

/** Accent selection is local to this device, matching the original web client's local theme preference. */
internal object NativeAppearancePreferences {
    private const val PREFS = "flopram_appearance"
    private const val KEY_ACCENT = "accent_color"
    const val DEFAULT_ACCENT = "#2F7BFF"
    val accents = listOf(
        "Green" to "#059669",
        "Blue" to "#2F7BFF",
        "Purple" to "#9333EA",
        "Red" to "#DC2626",
        "Orange" to "#EA580C",
        "Pink" to "#DB2777",
        "Teal" to "#0D9488",
        "Indigo" to "#4F46E5",
        "Yellow" to "#CA8A04",
        "Gray" to "#6B7280"
    )

    fun selectedAccent(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_ACCENT, DEFAULT_ACCENT) ?: DEFAULT_ACCENT

    fun load(context: Context) {
        val stored = selectedAccent(context)
        val legacyDefault = stored.equals("#3985FF", ignoreCase = true) ||
            stored.equals("#1D63FF", ignoreCase = true) ||
            stored.equals("#2F7BFF", ignoreCase = true)
        apply(if (legacyDefault) DEFAULT_ACCENT else stored)
        // Apply the persisted theme to the shared palette before the rest of the native UI settles.
        FlopramPalette.applyTheme(NativeThemePreferences.isLightMode(context))
    }

    fun setAccent(context: Context, hex: String) {
        val valid = accents.any { it.second.equals(hex, ignoreCase = true) }
        if (!valid) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_ACCENT, hex.uppercase()).apply()
        apply(hex)
    }

    private fun apply(hex: String) {
        val parsed = runCatching { Color(AndroidColor.parseColor(hex)) }.getOrDefault(Color(0xFF2F7BFF))
        FlopramPalette.primary = parsed
        FlopramPalette.accent = parsed
    }
}

internal enum class FlopramDestination(val label: String) {
    HOME("Home"),
    CHATS("Chats"),
    SPACES("Spaces"),
    YOU("You")
}

internal enum class ConversationFilter(val label: String) {
    ALL("All"),
    UNREAD("Unread"),
    FAVOURITES("Favourites"),
    GROUPS("Groups"),
    PERSONAL("Personal")
}

internal enum class CallMediaType { VOICE, VIDEO }

internal sealed interface NativeCallState {
    data object Idle : NativeCallState
    data class Outgoing(val peerId: String, val media: CallMediaType) : NativeCallState
    data class Incoming(val peerId: String, val displayName: String, val media: CallMediaType) : NativeCallState
    data class Connecting(val peerId: String, val media: CallMediaType) : NativeCallState
    data class Connected(val peerId: String, val media: CallMediaType, val startedAtMillis: Long) : NativeCallState
    data class Ending(val peerId: String) : NativeCallState
    data class Failed(val message: String) : NativeCallState
}

internal enum class NotificationActionKind {
    OPEN_CONVERSATION,
    REPLY_TO_MESSAGE,
    ANSWER_VOICE_CALL,
    ANSWER_VIDEO_CALL,
    DECLINE_CALL,
    MARK_AS_READ
}

internal data class NativeNotificationAction(
    val kind: NotificationActionKind,
    val label: String,
    val requiresAuthentication: Boolean = true
)

internal data class ConversationSummary(
    val id: String,
    val title: String,
    val preview: String,
    val unreadCount: Int = 0,
    val isFavourite: Boolean = false,
    val isGroup: Boolean = false,
    val isPinned: Boolean = false,
    val timestampMillis: Long = 0L
)

/** Pure filtering keeps list behaviour consistent across search and filter chips. */
internal fun filterConversations(
    conversations: List<ConversationSummary>,
    query: String,
    filter: ConversationFilter
): List<ConversationSummary> {
    val normalizedQuery = query.trim()
    return conversations
        .asSequence()
        .filter { conversation ->
            normalizedQuery.isEmpty() ||
                conversation.title.contains(normalizedQuery, ignoreCase = true) ||
                conversation.preview.contains(normalizedQuery, ignoreCase = true)
        }
        .filter { conversation ->
            when (filter) {
                ConversationFilter.ALL -> true
                ConversationFilter.UNREAD -> conversation.unreadCount > 0
                ConversationFilter.FAVOURITES -> conversation.isFavourite
                ConversationFilter.GROUPS -> conversation.isGroup
                ConversationFilter.PERSONAL -> !conversation.isGroup
            }
        }
        .sortedWith(compareByDescending<ConversationSummary> { it.isPinned }
            .thenByDescending { it.timestampMillis })
        .toList()
}

internal data class NativeCallRecord(
    val id: String,
    val peerId: String,
    val peerName: String,
    val peerAvatar: String?,
    val type: CallMediaType,
    val status: String,
    val durationSeconds: Int?,
    val outgoing: Boolean,
    val createdAt: String
)

internal data class NativeContact(
    val id: String,
    val username: String,
    val avatar: String?,
    val online: Boolean,
    val lastSeen: String? = null,
    val customStatus: String? = null
)

internal data class NativeStatusItem(
    val id: String,
    val text: String,
    val mediaUrl: String?,
    val mediaType: String?,
    val backgroundColor: String,
    val createdAt: String,
    val viewed: Boolean,
    val liked: Boolean,
    val likeCount: Int,
    val viewCount: Int,
    val authorId: String = "",
    val authorName: String = "",
    val authorAvatar: String? = null,
    val expiresAt: String? = null
)

internal data class NativeStatusGroup(
    val userId: String,
    val username: String,
    val avatar: String?,
    val statuses: List<NativeStatusItem>,
    val allViewed: Boolean,
    val isMine: Boolean,
    val groupChatId: String? = null,
    val title: String? = null,
    val muted: Boolean = false
)

internal data class NativeChannel(
    val id: String,
    val name: String,
    val description: String,
    val avatar: String?,
    val creatorName: String,
    val followerCount: Int,
    val messageCount: Int,
    val isFollowing: Boolean,
    val isOwner: Boolean
)

internal data class NativeChannelMessage(
    val id: String,
    val text: String,
    val mediaUrl: String?,
    val createdAt: String
)

/**
 * Uploads can be stored as an absolute Cloudinary URL or as a path relative
 * to the API origin. Coil needs an absolute URL for both cases.
 */
internal fun absoluteMediaUrl(value: String): String {
    if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("data:")) return value
    return BuildConfig.SOCKET_BASE_URL.trimEnd('/') + "/" + value.trimStart('/')
}

/** Local wall-clock label for a server ISO timestamp. */
internal fun nativeClockTime(value: String): String {
    if (value.isBlank()) return ""
    return runCatching {
        java.time.Instant.parse(value)
            .atZone(java.time.ZoneId.systemDefault())
            .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
    }.getOrElse { value.take(16).replace("T", " ") }
}

/** WhatsApp-style relative label for a contact's last online timestamp. */
internal fun nativeLastSeenLabel(value: String?): String? {
    if (value.isNullOrBlank() || value == "null") return null
    return runCatching {
        val zone = java.time.ZoneId.systemDefault()
        val seen = java.time.Instant.parse(value).atZone(zone)
        val now = java.time.ZonedDateTime.now(zone)
        val time = seen.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
        when {
            seen.toLocalDate() == now.toLocalDate() -> "last seen today at $time"
            seen.toLocalDate() == now.toLocalDate().minusDays(1) -> "last seen yesterday at $time"
            else -> "last seen " + seen.format(java.time.format.DateTimeFormatter.ofPattern("d MMM"))
        }
    }.getOrNull()
}

/** The server stores several list fields as JSON strings inside JSON. */
internal fun parseNativeStringList(value: Any?): List<String> {
    val array = when (value) {
        is org.json.JSONArray -> value
        is String -> runCatching { org.json.JSONArray(value) }.getOrNull()
        else -> null
    } ?: return emptyList()
    return buildList {
        for (index in 0 until array.length()) {
            val item = array.optString(index)
            if (item.isNotBlank() && item != "null") add(item)
        }
    }
}
