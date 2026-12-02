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
    val background = Color(0xFF000000)
    val surface = Color(0xFF0A0A0C)
    val elevatedSurface = Color(0xFF16181D)
    val surfaceElevated get() = elevatedSurface
    var primary by mutableStateOf(Color(0xFF1D63FF))
    var accent by mutableStateOf(Color(0xFF1D63FF))
    val textPrimary = Color(0xFFFFFFFF)
    val textSecondary = Color(0xFF8E929B)
    val divider = Color(0x1FFFFFFF)
    val danger = Color(0xFFFF4965)
    val success = Color(0xFF22C55E)
    val warning = Color(0xFFF5A623)
}

internal object NativeLauncherIconPreferences {
    data class Choice(val id: String, val label: String, val component: String, val description: String)
    val choices = listOf(
        Choice("classic", "Flopram", "com.flopram.nativeapp.LauncherFlopram", "Original Flopram logo"),
        Choice("minimal", "Flopram Minimal", "com.flopram.nativeapp.LauncherFlopramMinimal", "Minimal Flopram monogram"),
        Choice("night", "Flopram Night", "com.flopram.nativeapp.LauncherFlopramNight", "Dark Flopram monogram"),
        Choice("calculator", "Calculator", "com.flopram.nativeapp.LauncherCalculator", "Discreet calculator-style launcher"),
        Choice("weather", "Weather", "com.flopram.nativeapp.LauncherWeather", "Discreet weather-style launcher"),
        Choice("notes", "Notes", "com.flopram.nativeapp.LauncherNotes", "Discreet notes-style launcher")
    )
    private const val PREFS = "flopram_appearance"
    private const val KEY_ICON = "launcher_icon"
    fun selected(context: Context): String = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ICON, "classic") ?: "classic"
    fun select(context: Context, id: String) {
        val choice = choices.firstOrNull { it.id == id } ?: return
        val pm = context.packageManager
        choices.forEach { item ->
            pm.setComponentEnabledSetting(android.content.ComponentName(context, item.component),
                if (item.id == choice.id) android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED else android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                android.content.pm.PackageManager.DONT_KILL_APP)
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_ICON, id).apply()
    }
}

/** Accent selection is local to this device, matching the original web client's local theme preference. */
internal object NativeAppearancePreferences {
    private const val PREFS = "flopram_appearance"
    private const val KEY_ACCENT = "accent_color"
    const val DEFAULT_ACCENT = "#1D63FF"
    val accents = listOf(
        "Green" to "#059669",
        "Blue" to "#1D63FF",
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
        val legacyDefault = stored.equals("#3985FF", ignoreCase = true) || stored.equals("#2F7BFF", ignoreCase = true)
        apply(if (legacyDefault) DEFAULT_ACCENT else stored)
    }

    fun setAccent(context: Context, hex: String) {
        val valid = accents.any { it.second.equals(hex, ignoreCase = true) }
        if (!valid) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_ACCENT, hex.uppercase()).apply()
        apply(hex)
    }

    private fun apply(hex: String) {
        val parsed = runCatching { Color(AndroidColor.parseColor(hex)) }.getOrDefault(Color(0xFF1D63FF))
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
    val online: Boolean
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
    val viewCount: Int
)

internal data class NativeStatusGroup(
    val userId: String,
    val username: String,
    val avatar: String?,
    val statuses: List<NativeStatusItem>,
    val allViewed: Boolean,
    val isMine: Boolean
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
    if (value.startsWith("http://") || value.startsWith("https://")) return value
    return BuildConfig.SOCKET_BASE_URL.trimEnd('/') + "/" + value.trimStart('/')
}
