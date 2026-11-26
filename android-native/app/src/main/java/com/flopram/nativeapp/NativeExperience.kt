package com.flopram.nativeapp

import androidx.compose.ui.graphics.Color

/**
 * Native product contracts for the Flopram Android experience.
 *
 * These types deliberately separate UI state from transport implementations.
 * A screen must not claim an action succeeded until its repository reports success.
 */
internal object FlopramPalette {
    val background = Color(0xFF070B14)
    val surface = Color(0xFF101827)
    val elevatedSurface = Color(0xFF172338)
    val primary = Color(0xFF3985FF)
    val accent = Color(0xFF25C7D9)
    val textPrimary = Color(0xFFF5F7FC)
    val textSecondary = Color(0xFF9AAAC2)
    val divider = Color(0x263A5273)
    val danger = Color(0xFFFF4965)
    val success = Color(0xFF28C994)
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
