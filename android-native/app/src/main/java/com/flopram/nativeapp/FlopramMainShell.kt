@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)

package com.flopram.nativeapp

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitLongPressOrCancellation
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import coil.compose.AsyncImage
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import android.Manifest
import android.content.Context
import android.app.DownloadManager
import android.os.Environment
import android.widget.Toast
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.net.Uri
import android.provider.Settings
import android.provider.ContactsContract
import android.widget.MediaController
import android.widget.VideoView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.URL

private fun String.isTechnicalConnectivityError(): Boolean =
    contains("Unable to resolve host", ignoreCase = true) ||
        contains("No address associated with hostname", ignoreCase = true) ||
        contains("UnknownHostException", ignoreCase = true) ||
        contains("Failed to connect to", ignoreCase = true) ||
        contains("Unable to connect to", ignoreCase = true) ||
        contains("Offline mode", ignoreCase = true) ||
        contains("Showing saved conversations", ignoreCase = true) ||
        contains("Connect to the internet", ignoreCase = true) ||
        contains("Saved on this device", ignoreCase = true) ||
        contains("Waiting for a connection", ignoreCase = true) ||
        contains("Waiting for conversation sync", ignoreCase = true) ||
        contains("Could not reach Flopram", ignoreCase = true) ||
        contains("Check your connection", ignoreCase = true) ||
        contains("Saved chats remain available", ignoreCase = true)

private enum class MainTab(val title: String) {
    HOME("Home"),
    BUSINESSES("Discover businesses"),
    CHATS("Chats"),
    SPACES("Spaces"),
    UPDATES("Updates"),
    CHANNELS("Channels"),
    CALLS("Calls"),
    COMMUNITIES("Communities"),
    SAVED("Saved"),
    FILES("Files"),
    PAYMENTS("Payments"),
    ORDERS("Orders"),
    FOLDERS("Chat folders"),
    AI("AI"),
    GHOST("Ghost Mode"),
    YOU("You"),
    // 4.4.6 Phase 4 — Explore screen, cart, bookings (NativeExplorePhase4.kt).
    EXPLORE("Explore"),
    CART("Cart"),
    BOOKINGS("Bookings")
}

@Composable
internal fun FlopramMainShell(
    account: Account,
    chats: List<NativeChat>,
    selectedChat: NativeChat?,
    callHistory: List<NativeCallRecord>,
    contacts: List<NativeContact>,
    callsLoadError: String?,
    messages: List<NativeMessage>,
    pendingMessages: List<JSONObject>,
    messageDraft: String,
    busy: Boolean,
    chatError: String?,
    statusGroups: List<NativeStatusGroup>,
    statusesLoading: Boolean,
    statusesError: String?,
    myChannels: List<NativeChannel>,
    discoverChannels: List<NativeChannel>,
    channelsLoading: Boolean,
    channelsError: String?,
    selectedChannel: NativeChannel?,
    channelMessages: List<NativeChannelMessage>,
    channelMessagesLoading: Boolean,
    channelDraft: String,
    channelError: String?,
    typingLabel: String? = null,
    onRecordingState: (Boolean) -> Unit = {},
    onMessageDraft: (String) -> Unit,
    onBackFromChat: () -> Unit,
    onSendMessage: (String?) -> Unit,
    onReloadMessages: () -> Unit,
    onSendAttachment: (Uri) -> Unit,
    onSendVoiceNote: (java.io.File, Int) -> Unit,
    onRetryPending: () -> Unit,
    onOpenChat: (NativeChat) -> Unit,
    onStartCall: (String?, String, String, String?, CallMediaType) -> Unit,
    // 4.4.6 — group voice call (audio-only mesh, NativeCallingPhase4.kt).
    // Default no-op keeps older call sites compiling.
    onStartGroupCall: (NativeChat) -> Unit = {},
    onRefreshStatuses: () -> Unit,
    onCreateStatus: (String, String, List<Uri>, StatusAudience) -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    groupStatusGroups: List<NativeStatusGroup>,
    groupStatusesLoading: Boolean,
    groupStatusesError: String?,
    onRefreshGroupStatuses: () -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit,
    onViewGroupStatus: (String) -> Unit,
    onLikeGroupStatus: (String) -> Unit,
    groupLikeBusyIds: Set<String> = emptySet(),
    onMuteStatusUser: (String) -> Unit,
    onUnmuteStatusUser: (String) -> Unit,
    onOpenChannel: (NativeChannel) -> Unit,
    onCloseChannel: () -> Unit,
    onChannelDraft: (String) -> Unit,
    onSendChannelMessage: () -> Unit,
    onToggleChannelFollow: (NativeChannel) -> Unit,
    onRefreshChannels: () -> Unit,
    onRefreshChats: () -> Unit,
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onUploadAvatar: suspend (Uri) -> Unit,
    onSaveChannel: suspend (String?, String, String, Uri?) -> Unit,
    onDeleteChannel: suspend (String) -> Unit,
    onSendChannelAttachment: (NativeChannel, Uri, String) -> Unit,
    onUpdateCommunity: suspend (String, String, String, Uri?) -> JSONObject,
    onGroupJoined: (String) -> Unit = {},
    onOpenBusinessChat: (String, String, String?) -> Unit,
    catalogueProducts: List<CatalogueProduct> = emptyList(),
    catalogueLoading: Boolean = false,
    onStartDirectChat: (String, String, String?) -> Unit,
    onCreateGroupChat: (String, List<String>) -> Unit,
    onSignOut: () -> Unit
) {
    val appearanceContext = LocalContext.current
    LaunchedEffect(Unit) {
        NativeAppearancePreferences.load(appearanceContext)
        // Register the persistent 12-hour update monitor when the signed-in
        // shell starts; WorkManager survives process death and device reboot.
        NativeUpdatePreferences.schedule(appearanceContext)
    }
    LaunchedEffect(chats) {
        NativeShareShortcuts.publish(appearanceContext, chats)
        FlopramHomeWidget.updateSuggestions(appearanceContext, chats)
    }
    var tab by remember { mutableStateOf(MainTab.CHATS) }
    var previousTab by remember { mutableStateOf(MainTab.CHATS) }
    var activeSettingsSection by remember { mutableStateOf<String?>(null) }
    var showExplore by remember { mutableStateOf(false) }
    var updatesInitialSection by remember { mutableStateOf("recent") }
    val onOpenUpdatesGroups: () -> Unit = { updatesInitialSection = "groups"; tab = MainTab.UPDATES }
    // 4.4.6 — global search overlay (Search Anything), opened from the
    // header search icon on every primary screen.
    var showGlobalSearch by remember { mutableStateOf(false) }
    // 4.4.5 — a home catalogue product tap opens Discover with that
    // business's sheet already open (see BusinessDiscoveryScreen preselect).
    var discoverBusinessId by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var chatFilter by remember { mutableStateOf("All") }
    var newChatRequest by remember { mutableIntStateOf(0) }
    BackHandler(enabled = selectedChat != null || showGlobalSearch || selectedChannel != null || activeSettingsSection != null || tab !in setOf(MainTab.HOME, MainTab.CHATS, MainTab.UPDATES, MainTab.CALLS, MainTab.COMMUNITIES, MainTab.YOU)) {
        when {
            selectedChat != null -> onBackFromChat()
            showGlobalSearch -> showGlobalSearch = false
            selectedChannel != null -> onCloseChannel()
            activeSettingsSection != null -> activeSettingsSection = null
            else -> tab = if (previousTab != tab) previousTab else MainTab.HOME
        }
    }
    val visibleChats = remember(chats, query, chatFilter) {
        chats.filter { chat ->
            val matchesQuery = query.isBlank() || chat.title.contains(query, true) || chat.preview.contains(query, true)
            val matchesFilter = when (chatFilter) {
                "Unread" -> chat.unreadCount > 0
                "Groups" -> chat.isGroup
                "Archived" -> chat.isArchived
                "Contacts" -> !chat.isGroup && !chat.isArchived
                else -> !chat.isArchived
            }
            matchesQuery && matchesFilter
        }.sortedWith(
            compareByDescending<NativeChat> { it.pinnedMessageId != null }
                .thenByDescending { it.updatedAt }
        )
    }

    val openSettings = {
        if (tab != MainTab.YOU) {
            previousTab = if (tab == MainTab.GHOST) MainTab.HOME else tab
        }
        tab = MainTab.YOU
    }
    Column(
        Modifier.fillMaxSize().background(FlopramPalette.background)
    ) {
        if (selectedChat == null && showGlobalSearch) {
            // 4.4.6 — Search Anything replaces the tab content (and the dock)
            // while open; back closes it and returns to the previous tab.
            GlobalSearchScreen(
                chats = chats,
                contacts = contacts,
                accountId = account.id,
                account = account,
                onOpenChat = { chat ->
                    showGlobalSearch = false
                    onOpenChat(chat)
                },
                onStartDirectChat = { userId, username, avatar ->
                    showGlobalSearch = false
                    onStartDirectChat(userId, username, avatar)
                },
                onClose = { showGlobalSearch = false }
            )
        } else if (selectedChat == null) {
            FlopramTopBar(
                account = account,
                tab = tab,
                showHomeButton = selectedChannel == null && (tab != MainTab.YOU || activeSettingsSection == null) && tab in setOf(MainTab.HOME, MainTab.CHATS, MainTab.UPDATES, MainTab.CALLS, MainTab.COMMUNITIES, MainTab.YOU),
                pageTitle = activeSettingsSection ?: if (tab == MainTab.CHANNELS) "Updates" else tab.title,
                onBack = { if (selectedChannel != null) onCloseChannel() else if (activeSettingsSection != null) activeSettingsSection = null else tab = if (previousTab != tab) previousTab else MainTab.HOME },
                showExplore = showExplore,
                onExploreChange = { showExplore = it },
                onSearch = { showGlobalSearch = true },
                onOpenSettings = {
                    showExplore = false
                    openSettings()
                },
                onSelect = { destination ->
                    if (selectedChannel != null) onCloseChannel()
                    tab = destination
                }
            )
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (selectedChannel != null) {
                    Column(Modifier.fillMaxSize()) {
                        TextButton(
                            onClick = onCloseChannel,
                            modifier = Modifier.padding(start = 14.dp, top = 2.dp)
                        ) {
                            Icon(Icons.Filled.ArrowBack, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text("Updates · Channels")
                        }
                        ChannelDetailScreen(
                            channel = selectedChannel,
                            messages = channelMessages,
                            loading = channelMessagesLoading,
                            draft = channelDraft,
                            error = channelError,
                            onDraft = onChannelDraft,
                            onSend = onSendChannelMessage,
                            onToggleFollow = onToggleChannelFollow,
                            onSaveChannel = onSaveChannel,
                            onDeleteChannel = onDeleteChannel,
                            onAttach = onSendChannelAttachment
                        )
                    }
                } else when (tab) {
                    // 4.4.6 — SPACES has no screen (SpacesScreen was deleted;
                    // nothing selects this tab). The branch exists only
                    // because `when` over MainTab must be exhaustive.
                    MainTab.SPACES -> Unit
                    MainTab.HOME -> HomeScreen(
                        account = account,
                        chats = chats,
                        statusGroups = statusGroups,
                        callHistory = callHistory,
                        catalogueProducts = catalogueProducts,
                        catalogueLoading = catalogueLoading,
                        onOpenCatalogueProduct = { product ->
                            discoverBusinessId = product.businessUserId
                            tab = MainTab.BUSINESSES
                        },
                        onTab = { tab = it },
                        onOpenUpdates = { tab = MainTab.UPDATES },
                        onOpenContext = { destination ->
                            tab = when (destination) {
                                "calls" -> MainTab.CALLS
                                "assistant" -> MainTab.AI
                                "saved" -> MainTab.SAVED
                                else -> MainTab.HOME
                            }
                        },
                        onOpenChat = onOpenChat,
                        onOpenNewChat = {
                            tab = MainTab.CHATS
                            newChatRequest++
                        }
                    )
                    // 4.4.6 — SpacesScreen deleted: it was a second, poorer
                    // Explore (3 entries) next to the 14-tile Explore sheet.
                    // MainTab.SPACES no longer has a screen; nothing selects
                    // it (the dock never did), so there is no branch for it.
                    MainTab.BUSINESSES -> BusinessDiscoveryScreen(
                        onSettingsAction = onSettingsAction,
                        onOpenChat = onOpenBusinessChat,
                        preselectedUserId = discoverBusinessId,
                        onPreselectedConsumed = { discoverBusinessId = null }
                    )
                    MainTab.CHATS -> ChatsScreen(
                        chats = visibleChats,
                        query = query,
                        onQuery = { query = it },
                        filter = chatFilter,
                        onFilter = { chatFilter = it },
                        chatError = chatError,
                        onRefresh = onRefreshChats,
                        onOpenChat = onOpenChat,
                        onSettingsAction = onSettingsAction,
                        onStartDirectChat = onStartDirectChat,
                        onCreateGroupChat = onCreateGroupChat,
                        newChatRequest = newChatRequest
                    )
                    MainTab.UPDATES, MainTab.CHANNELS -> UpdatesScreen(
                        account = account,
                        groups = statusGroups,
                        groupFeeds = groupStatusGroups,
                        loading = statusesLoading,
                        groupLoading = groupStatusesLoading,
                        error = statusesError,
                        groupError = groupStatusesError,
                        onRefresh = onRefreshStatuses,
                        onRefreshGroups = onRefreshGroupStatuses,
                        onCreateStatus = onCreateStatus,
                        onViewStatus = onViewStatus,
                        onLikeStatus = onLikeStatus,
                        onDeleteStatus = onDeleteStatus,
                        onDeleteGroupStatus = onDeleteGroupStatus,
                        onReplyToStatus = onReplyToStatus,
                        onViewGroupStatus = onViewGroupStatus,
                        onLikeGroupStatus = onLikeGroupStatus,
                        groupLikeBusyIds = groupLikeBusyIds,
                        onMuteStatusUser = onMuteStatusUser,
                        onUnmuteStatusUser = onUnmuteStatusUser,
                        contacts = contacts,
                        initialSection = if (tab == MainTab.CHANNELS) "channels" else updatesInitialSection,
                        myChannels = myChannels,
                        discoverChannels = discoverChannels,
                        channelsLoading = channelsLoading,
                        channelsError = channelsError,
                        onRefreshChannels = onRefreshChannels,
                        onOpenChannel = { channel ->
                            tab = MainTab.CHANNELS
                            onOpenChannel(channel)
                        },
                        onToggleChannelFollow = onToggleChannelFollow,
                        onSaveChannel = onSaveChannel
                    )
                    MainTab.CALLS -> CallsScreen(callHistory, contacts, callsLoadError, onStartCall)
                    MainTab.COMMUNITIES -> CommunitiesScreen(
                        accountId = account.id,
                        chats = chats,
                        onOpenChat = onOpenChat,
                        onAction = onSettingsAction,
                        onUpdateCommunity = onUpdateCommunity,
                        onGroupJoined = onGroupJoined
                    )
                    MainTab.SAVED -> SavedMessagesScreen(
                        chats = chats,
                        onOpenChat = onOpenChat,
                        onAction = onSettingsAction
                    )
                    MainTab.FILES -> FilesHubScreen(
                        chats = chats,
                        onAction = onSettingsAction,
                        onOpenChat = onOpenChat
                    )
                    MainTab.PAYMENTS -> PaymentsHubScreen(
                        accountId = account.id,
                        onAction = onSettingsAction
                    )
                    MainTab.ORDERS -> OrdersHubScreen(
                        onAction = onSettingsAction,
                        onChatWithBusiness = onStartDirectChat
                    )
                    MainTab.EXPLORE -> ExplorePhase4Screen(
                        catalogueProducts = catalogueProducts,
                        catalogueLoading = catalogueLoading,
                        contacts = contacts,
                        onSettingsAction = onSettingsAction,
                        onOpenBusiness = { userId ->
                            discoverBusinessId = userId
                            tab = MainTab.BUSINESSES
                        },
                        onStartDirectChat = onStartDirectChat,
                        onOpenCommunities = { tab = MainTab.COMMUNITIES },
                        onOpenAiTools = { tab = MainTab.AI },
                        onOpenCart = { tab = MainTab.CART },
                        onOpenBookings = { tab = MainTab.BOOKINGS },
                        onOpenOrders = { tab = MainTab.ORDERS }
                    )
                    MainTab.CART -> ExploreCartScreen(
                        onOpenExplore = { tab = MainTab.EXPLORE },
                        onOpenOrders = { tab = MainTab.ORDERS },
                        onOpenBusinessChat = onOpenBusinessChat
                    )
                    MainTab.BOOKINGS -> ExploreBookingsScreen(
                        onOpenExplore = { tab = MainTab.EXPLORE },
                        onOpenBusinessChat = onOpenBusinessChat
                    )
                    MainTab.FOLDERS -> FoldersHubScreen(
                        chats = chats,
                        onAction = onSettingsAction,
                        onOpenChat = onOpenChat
                    )
                    MainTab.AI -> AiToolsScreen(onAction = onSettingsAction)
                    MainTab.GHOST -> GhostModeScreen(
                        onBack = { tab = MainTab.YOU },
                        onAction = onSettingsAction
                    )
                    MainTab.YOU -> ProfileScreen(
                        account = account,
                        activeSection = activeSettingsSection,
                        onActiveSectionChange = { activeSettingsSection = it },
                        statusGroups = statusGroups,
                        myChannels = myChannels,
                        onSignOut = onSignOut,
                        onAccountDeleted = onSignOut,
                        onUpdatePrivacy = onUpdatePrivacy,
                        onSettingsAction = onSettingsAction,
                        onUploadAvatar = onUploadAvatar,
                        onOpenGhostMode = { previousTab = tab; tab = MainTab.GHOST },
                        onOpenTab = { previousTab = tab; tab = it }
                    )
                }
            }
            if (selectedChannel == null && (tab != MainTab.YOU || activeSettingsSection == null) && tab in setOf(MainTab.HOME, MainTab.CHATS, MainTab.UPDATES, MainTab.CALLS, MainTab.COMMUNITIES, MainTab.YOU)) {
            BottomNavigationBar(
                tab = tab,
                profileAvatar = account.avatar,
                profileName = account.username,
                unreadMessages = chats.sumOf { it.unreadCount },
                newStatusUsers = statusGroups.count { !it.isMine && !it.allViewed && !it.muted },
                missedCalls = callHistory.count { !it.outgoing && it.status.equals("missed", true) },
                exploreActive = showExplore,
                onExplore = {
                    if (selectedChannel != null) onCloseChannel()
                    showExplore = true
                },
                onSelect = { destination ->
                    if (selectedChannel != null) onCloseChannel()
                    previousTab = tab
                    if (destination == MainTab.YOU) openSettings() else tab = destination
                }
            )
            }
        } else {
            ConversationScreen(
                account = account,
                chat = selectedChat,
                contacts = contacts,
                allChats = chats,
                commonGroups = chats.filter { it.isGroup && selectedChat.peerId != null && selectedChat.peerId in it.memberIds },
                onViewUserChannel = { userId ->
                    val response = onSettingsAction("user-personal-channel", JSONObject().put("userId", userId))
                    val ch = response.optJSONObject("channel") ?: error("This user has no channel yet.")
                    val creator = ch.optJSONObject("creator") ?: JSONObject()
                    val counts = ch.optJSONObject("_count") ?: JSONObject()
                    onOpenChannel(NativeChannel(id = ch.optString("id"), name = ch.optString("name").ifBlank { "User channel" }, description = ch.optString("description"), avatar = ch.optString("avatar").takeIf { it.isNotBlank() && it != "null" }, creatorName = creator.optString("username").ifBlank { "Flopram user" }, followerCount = counts.optInt("followers"), messageCount = counts.optInt("messages"), isFollowing = ch.optBoolean("isFollowing"), isOwner = false))
                    tab = MainTab.CHANNELS
                    onBackFromChat()
                },
                onOpenChat = onOpenChat,
                onReplyToStatus = onReplyToStatus,
                onOpenUpdatesGroups = onOpenUpdatesGroups,
                messages = messages,
                pendingMessages = pendingMessages,
                draft = messageDraft,
                busy = busy,
                error = chatError,
                typingLabel = typingLabel,
                onRecordingState = onRecordingState,
                onDraft = onMessageDraft,
                onBack = onBackFromChat,
                onSend = onSendMessage,
                onReloadMessages = onReloadMessages,
                onRefreshChats = onRefreshChats,
                onSendAttachment = onSendAttachment,
                onSendVoiceNote = onSendVoiceNote,
                onRetryPending = onRetryPending,
                onStartCall = { media ->
                    val peerId = selectedChat.peerId
                    if (peerId != null) {
                        onStartCall(selectedChat.id, peerId, selectedChat.title, selectedChat.avatar, media)
                    }
                },
                // 4.4.6 — group voice call (audio-only mesh); only offered
                // for group chats, via the options menu row below.
                onStartGroupCall = { onStartGroupCall(selectedChat) },
                onOpenExplore = { onBackFromChat(); tab = MainTab.EXPLORE },
                onOpenAi = { onBackFromChat(); tab = MainTab.AI },
                // 4.4.6 Phase 3 — block/unblock reuses the existing
                // "blocked-users" settings action (PUT /api/auth/profile),
                // which refreshes the account in MainActivity.
                onBlockUser = { peerId, block ->
                    val current = parseNativeStringList(account.blockedUsers)
                    val next = if (block) (current + peerId).distinct() else current - peerId
                    onSettingsAction("blocked-users", JSONObject().put("blockedUsers", JSONArray(next)))
                }
            )
        }
    }
    // 4.4.6 — share-in target picker. Text is prefilled as the draft (the
    // user still taps Send in the chat); media goes through the existing
    // attachment path after the chat opens (a short delay lets the
    // selected-chat state settle first). The pending share is cleared
    // once a target is picked or the sheet is dismissed.
    val pendingShare by AppNavigation.pendingShare.collectAsState()
    val pendingShareChatId by AppNavigation.pendingShareChatId.collectAsState()
    val shareScope = rememberCoroutineScope()
    LaunchedEffect(pendingShare, pendingShareChatId, chats) {
        val shared = pendingShare ?: return@LaunchedEffect
        val targetId = pendingShareChatId ?: return@LaunchedEffect
        val target = chats.firstOrNull { it.id == targetId }
        if (target != null) {
            AppNavigation.pendingShareChatId.value = null
            AppNavigation.pendingShare.value = null
            onOpenChat(target)
            shared.text?.let(onMessageDraft)
            if (shared.uris.isNotEmpty()) {
                shareScope.launch {
                    delay(400L)
                    shared.uris.forEach { onSendAttachment(it) }
                }
            }
        } else if (chats.isNotEmpty()) {
            // The saved shortcut may refer to a chat that has since been
            // deleted. Fall back to the normal destination picker.
            AppNavigation.pendingShareChatId.value = null
        }
    }
    if (pendingShareChatId == null) pendingShare?.let { shared ->
        ShareTargetSheet(
            content = shared,
            chats = chats,
            onPickChat = { chat ->
                AppNavigation.pendingShare.value = null
                onOpenChat(chat)
                shared.text?.let { onMessageDraft(it) }
                if (shared.uris.isNotEmpty()) {
                    shareScope.launch {
                        delay(400L)
                        shared.uris.forEach { onSendAttachment(it) }
                    }
                }
            },
            onPickNewChat = {
                AppNavigation.pendingShare.value = null
                tab = MainTab.CHATS
                newChatRequest++
                // The text stays available as the draft once the new chat
                // opens; media cannot be sent until a chat exists.
                shared.text?.let { onMessageDraft(it) }
            },
            onPickStatus = {
                AppNavigation.pendingShare.value = null
                onCreateStatus(
                    shared.text.orEmpty(),
                    "#16a34a",
                    shared.uris,
                    StatusAudience()
                )
                tab = MainTab.UPDATES
            },
            onDismiss = { AppNavigation.pendingShare.value = null },
        )
    }
}

@Composable
private fun ConversationScreen(
    account: Account,
    chat: NativeChat,
    contacts: List<NativeContact>,
    allChats: List<NativeChat>,
    commonGroups: List<NativeChat>,
    onViewUserChannel: suspend (String) -> Unit,
    onOpenChat: (NativeChat) -> Unit = {},
    onReplyToStatus: (String, String, String) -> Unit = { _, _, _ -> },
    onOpenUpdatesGroups: (() -> Unit)? = null,
    messages: List<NativeMessage>,
    pendingMessages: List<JSONObject>,
    draft: String,
    busy: Boolean,
    error: String?,
    typingLabel: String?,
    onRecordingState: (Boolean) -> Unit,
    onDraft: (String) -> Unit,
    onBack: () -> Unit,
    onSend: (String?) -> Unit,
    onReloadMessages: () -> Unit,
    onRefreshChats: () -> Unit,
    onSendAttachment: (Uri) -> Unit,
    onSendVoiceNote: (java.io.File, Int) -> Unit,
    onRetryPending: () -> Unit,
    onStartCall: (CallMediaType) -> Unit,
    // 4.4.6 — group voice call (audio-only mesh). No-op for 1-1 chats.
    onStartGroupCall: () -> Unit = {},
    onOpenExplore: () -> Unit = {},
    onOpenAi: () -> Unit = {},
    onBlockUser: suspend (String, Boolean) -> Unit
) {
    val context = LocalContext.current
    var showAttachmentOptions by remember { mutableStateOf(false) }
    var showEmojiPicker by remember { mutableStateOf(false) }
    var showScheduleSheet by remember(chat.id) { mutableStateOf(false) }
    var showPaymentSheet by remember(chat.id) { mutableStateOf(false) }
    var showContactSheet by remember(chat.id) { mutableStateOf(false) }
    var showPollSheet by remember(chat.id) { mutableStateOf(false) }
    var showWallpaperSheet by remember(chat.id) { mutableStateOf(false) }
    // 4.4.6 Phase 3 — chat options / pickers / camera state.
    var showGifPicker by remember(chat.id) { mutableStateOf(false) }
    var showStickerPicker by remember(chat.id) { mutableStateOf(false) }
    var showMediaSheet by remember(chat.id) { mutableStateOf(false) }
    var showDisappearingSheet by remember(chat.id) { mutableStateOf(false) }
    var showReportSheet by remember(chat.id) { mutableStateOf(false) }
    var reportSubmitting by remember(chat.id) { mutableStateOf(false) }
    var reportError by remember(chat.id) { mutableStateOf<String?>(null) }
    var reportSubmitted by remember(chat.id) { mutableStateOf(false) }
    var showInfoMessage by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var muted by remember(chat.id) { mutableStateOf(chat.isMuted) }
    var disappearing by remember(chat.id) { mutableStateOf(chat.disappearingDuration) }
    var blocked by remember(chat.id) { mutableStateOf(chat.peerId != null && parseNativeStringList(account.blockedUsers).contains(chat.peerId)) }
    var confirmClearChat by remember(chat.id) { mutableStateOf(false) }
    var confirmBlock by remember(chat.id) { mutableStateOf(false) }
    var clearingChat by remember(chat.id) { mutableStateOf(false) }
    var exportingChat by remember(chat.id) { mutableStateOf(false) }
    var mutingBusy by remember(chat.id) { mutableStateOf(false) }
    var blockingBusy by remember(chat.id) { mutableStateOf(false) }
    var sendingRemoteImage by remember(chat.id) { mutableStateOf(false) }
    var cameraRationale by remember(chat.id) { mutableStateOf(false) }
    var cameraUri by remember(chat.id) { mutableStateOf<Uri?>(null) }
    var wallpaper by remember(chat.id) { mutableStateOf(chat.wallpaper) }
    var viewerUrl by remember(chat.id) { mutableStateOf<String?>(null) }
    var showSearch by remember(chat.id) { mutableStateOf(false) }
    var showCallMenu by remember(chat.id) { mutableStateOf(false) }
    var searchQuery by remember(chat.id) { mutableStateOf("") }
    var searchResults by remember(chat.id) { mutableStateOf<List<NativeMessage>>(emptyList()) }
    var searching by remember(chat.id) { mutableStateOf(false) }
    var searchError by remember(chat.id) { mutableStateOf<String?>(null) }
    var sendViewOnce by remember(chat.id) { mutableStateOf(false) }
    var viewOnceBusy by remember(chat.id) { mutableStateOf(false) }
    var isRecording by remember { mutableStateOf(false) }
    var recordingAmplitude by remember { mutableFloatStateOf(0f) }
    var pendingDownload by remember { mutableStateOf<Pair<String, String>?>(null) }
    var recordStartedAt by remember { mutableLongStateOf(0L) }
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recordFile by remember { mutableStateOf<java.io.File?>(null) }
    var recordError by remember { mutableStateOf<String?>(null) }
    var editorUri by remember(chat.id) { mutableStateOf<Uri?>(null) }
    var videoEditorUri by remember(chat.id) { mutableStateOf<Uri?>(null) }
    fun beginVoiceRecording() {
        val file = java.io.File.createTempFile("flopram-voice-", ".m4a", context.cacheDir)
        val activeRecorder = createNativeMediaRecorder(context)
        try {
            activeRecorder.setAudioSource(MediaRecorder.AudioSource.MIC)
            activeRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            activeRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            activeRecorder.setOutputFile(file.absolutePath)
            activeRecorder.prepare()
            activeRecorder.start()
            recorder = activeRecorder
            recordFile = file
            recordStartedAt = System.currentTimeMillis()
            recordError = null
            isRecording = true
            onRecordingState(true)
        } catch (e: Exception) { runCatching { activeRecorder.release() }; file.delete(); recordError = e.message ?: "Voice recording could not start." }
    }
    val attachmentPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            val mime = context.contentResolver.getType(uri)
            when {
                mime?.startsWith("image/") == true -> editorUri = uri
                mime?.startsWith("video/") == true -> videoEditorUri = uri
                else -> onSendAttachment(uri)
            }
        }
    }
    // 4.4.6 Phase 3 — modern photo picker (no storage permission needed;
    // falls back to the document picker where the photo picker is absent).
    val visualMediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            val mime = context.contentResolver.getType(uri)
            when {
                mime?.startsWith("image/") == true -> editorUri = uri
                mime?.startsWith("video/") == true -> videoEditorUri = uri
                else -> onSendAttachment(uri)
            }
        }
    }
    val ownGifPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onSendAttachment(uri)
    }
    val ownStickerPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onSendAttachment(uri)
    }
    var actionStatus by remember(chat.id) { mutableStateOf<String?>(null) }
    val storagePermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val pending = pendingDownload
        pendingDownload = null
        if (granted && pending != null) {
            startNativeAttachmentDownload(context, pending.first, pending.second)
            actionStatus = "Download started. Find the file in Downloads or in your notification shade."
        } else if (!granted) {
            actionStatus = "Storage permission is needed to save this file."
            Toast.makeText(context, "Storage permission is needed to save this file.", Toast.LENGTH_LONG).show()
        }
    }
    val microphonePermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) beginVoiceRecording() else recordError = "Microphone permission is needed to record a voice note."
    }
    // 4.4.6 Phase 3 — camera capture via TakePicture + FileProvider.
    // Declared here (after actionStatus) because the permission callback
    // writes actionStatus on denial.
    val takePictureLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { success ->
        if (success) cameraUri?.let { onSendAttachment(it) }
        cameraUri = null
    }
    fun launchCamera() {
        val file = java.io.File.createTempFile("flopram-photo-", ".jpg", context.cacheDir)
        val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
        cameraUri = uri
        takePictureLauncher.launch(uri)
    }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            launchCamera()
        } else {
            val activity = context as? android.app.Activity
            if (activity != null && androidx.core.app.ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA)) {
                cameraRationale = true
            } else {
                actionStatus = "Camera permission is needed to take a photo. You can allow it in the app settings."
            }
        }
    }
    fun requestCamera() {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) launchCamera()
        else cameraPermission.launch(Manifest.permission.CAMERA)
    }
    fun finishVoiceRecording() {
        val file = recordFile
        val duration = ((System.currentTimeMillis() - recordStartedAt) / 1000L).toInt().coerceAtLeast(1)
        val stopped = runCatching { recorder?.stop() }.isSuccess
        runCatching { recorder?.release() }
        recorder = null; recordFile = null; isRecording = false
        onRecordingState(false)
        if (stopped && file != null && file.exists() && file.length() > 0L) onSendVoiceNote(file, duration)
        else { file?.delete(); recordError = "The voice note was too short. Record it again." }
    }
    fun cancelVoiceRecording() {
        val file = recordFile
        runCatching { recorder?.stop() }
        runCatching { recorder?.release() }
        recorder = null
        recordFile = null
        isRecording = false
        onRecordingState(false)
        file?.delete()
        recordError = null
    }
    var recordingElapsedSeconds by remember { mutableIntStateOf(0) }
    LaunchedEffect(isRecording, recordStartedAt) {
        while (isRecording) {
            recordingElapsedSeconds = ((System.currentTimeMillis() - recordStartedAt) / 1000L).toInt()
            recordingAmplitude = (runCatching { recorder?.maxAmplitude ?: 0 }.getOrDefault(0) / 32767f).coerceIn(0.04f, 1f)
            delay(90)
        }
    }

    LaunchedEffect(isRecording, chat.id) {
        while (isRecording) {
            onRecordingState(true)
            delay(2_000)
        }
    }
    val peer = contacts.firstOrNull { it.id == chat.peerId }
    val peerAvatar: String? = chat.avatar?.takeIf { it.isNotBlank() } ?: peer?.avatar?.takeIf { it.isNotBlank() }
    val profileScope = rememberCoroutineScope()
    var profileActionError by remember(chat.id) { mutableStateOf<String?>(null) }
    DisposableEffect(Unit) { onDispose { onRecordingState(false); runCatching { recorder?.stop() }; runCatching { recorder?.release() }; recordFile?.delete() } }
    var showProfilePreview by remember(chat.id) { mutableStateOf(false) }
    var showGroupInfo by remember(chat.id) { mutableStateOf(false) }
    var showConversationOptions by remember(chat.id) { mutableStateOf(false) }
    var showGroupSettings by remember(chat.id) { mutableStateOf(false) }
    var showGroupNotifications by remember(chat.id) { mutableStateOf(false) }
    var actionMessage by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var replyTo by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var confirmDeleteEveryone by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var editingMessage by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var editDraft by remember(chat.id) { mutableStateOf("") }
    var forwardingMessage by remember(chat.id) { mutableStateOf<NativeMessage?>(null) }
    var actionRunning by remember(chat.id) { mutableStateOf(false) }
    var pinnedMessageId by remember(chat.id) { mutableStateOf(chat.pinnedMessageId) }
    var pinnedText by remember(chat.id) { mutableStateOf(chat.pinnedText) }
    var starredIds by remember(chat.id) { mutableStateOf(setOf<String>()) }
    var suggestions by remember(chat.id) { mutableStateOf<List<String>>(emptyList()) }
    var suggesting by remember(chat.id) { mutableStateOf(false) }
    val actionScope = rememberCoroutineScope()

    LaunchedEffect(chat.id, searchQuery) {
        val query = searchQuery.trim()
        if (query.isBlank()) {
            searchResults = emptyList()
            searchError = null
            searching = false
            return@LaunchedEffect
        }
        searching = true
        searchError = null
        delay(350)
        try {
            searchResults = ChatExtrasApi.searchMessages(context, chat.id, query)
        } catch (e: Exception) {
            searchResults = emptyList()
            searchError = e.message ?: "Messages could not be searched."
        } finally {
            searching = false
        }
    }

    fun shareCurrentLocation() {
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as android.location.LocationManager
        val fix = listOf(
            android.location.LocationManager.GPS_PROVIDER,
            android.location.LocationManager.NETWORK_PROVIDER
        ).mapNotNull { provider ->
            runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
        }.maxByOrNull { it.time }
        if (fix == null) {
            actionStatus = "No location fix yet. Open Maps to get a fix, then try again."
            return
        }
        actionScope.launch {
            try {
                RichMessagesApi.sendLocation(context, chat.id, fix.latitude, fix.longitude, "Current Location")
                actionStatus = "Location shared."
                onReloadMessages()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The location could not be shared."
            }
        }
    }

    val locationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) shareCurrentLocation()
        else actionStatus = "Location permission is needed to share your location."
    }

    fun reactTo(message: NativeMessage, emoji: String) {
        actionScope.launch {
            try {
                MessageActionsApi.react(context, message.id, emoji)
                actionStatus = null
                onReloadMessages()
            } catch (e: Exception) {
                actionStatus = e.message ?: "Reaction failed."
            }
        }
    }

    fun deleteMessage(message: NativeMessage, forEveryone: Boolean) {
        actionScope.launch {
            try {
                MessageActionsApi.delete(context, message.id, forEveryone)
                actionStatus = null
                onReloadMessages()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The message could not be deleted."
            }
        }
    }

    fun editMessage(message: NativeMessage, text: String) {
        val trimmed = text.trim()
        if (trimmed.isBlank() || trimmed == message.text) return
        actionRunning = true
        actionScope.launch {
            try {
                MessageActionsApi.edit(context, message.id, trimmed)
                actionStatus = "Message updated."
                editingMessage = null
                onReloadMessages()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The message could not be edited."
            } finally {
                actionRunning = false
            }
        }
    }

    fun starMessage(message: NativeMessage) {
        actionScope.launch {
            try {
                val starred = MessageActionsApi.star(context, message.id)
                starredIds = if (starred) starredIds + message.id else starredIds - message.id
                actionStatus = if (starred) "Message starred." else "Message removed from starred."
            } catch (e: Exception) {
                actionStatus = e.message ?: "The message could not be starred."
            }
        }
    }

    fun pinMessage(message: NativeMessage) {
        val nextPinned = if (pinnedMessageId == message.id) null else message.id
        actionScope.launch {
            try {
                val response = MessageActionsApi.pin(context, chat.id, nextPinned)
                val pinned = response.optJSONObject("pinnedMessage")
                pinnedMessageId = response.optString("pinnedMessageId").takeIf { it.isNotBlank() && it != "null" } ?: nextPinned
                pinnedText = pinned?.optString("text")?.takeIf { it.isNotBlank() && it != "null" }
                    ?: if (nextPinned == null) null else message.text
                actionStatus = if (nextPinned == null) "Message unpinned." else "Message pinned."
                onRefreshChats()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The message could not be pinned."
            }
        }
    }

    fun forwardMessage(message: NativeMessage, targets: List<String>) {
        if (targets.isEmpty()) return
        actionRunning = true
        actionScope.launch {
            try {
                MessageActionsApi.forward(context, message.id, targets)
                forwardingMessage = null
                actionStatus = if (targets.size == 1) "Message forwarded." else "Message forwarded to ${targets.size} chats."
                onRefreshChats()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The message could not be forwarded."
            } finally {
                actionRunning = false
            }
        }
    }

    fun loadSuggestions() {
        if (messages.isEmpty() || suggesting) return
        suggesting = true
        actionScope.launch {
            try {
                suggestions = MessageActionsApi.suggest(
                    context,
                    messages.takeLast(6).map { it.sender to it.text }
                )
                actionStatus = null
            } catch (e: Exception) {
                actionStatus = e.message ?: "Smart replies are unavailable right now."
            } finally {
                suggesting = false
            }
        }
    }

    // 4.4.6 Phase 3 helpers — each calls a real backend route; failures
    // surface in actionStatus, never as a fake success.
    fun exportChat() {
        if (exportingChat) return
        exportingChat = true
        actionScope.launch {
            try {
                val json = ChatPhase3Api.exportChat(context, chat.id)
                val safeName = chat.title.replace(Regex("[^A-Za-z0-9._-]"), "_").take(60).ifBlank { "chat" }
                val uri = withContext(Dispatchers.IO) {
                    val file = java.io.File.createTempFile("flopram-chat-${safeName}-", ".json", context.cacheDir)
                    file.writeText(json)
                    androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
                }
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "application/json"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, "Flopram chat export — ${chat.title}")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(Intent.createChooser(share, "Export chat"))
                actionStatus = "Chat export ready — choose where to save it."
            } catch (e: Exception) {
                actionStatus = e.message ?: "The chat could not be exported."
            } finally {
                exportingChat = false
            }
        }
    }

    fun setBlockedPeer(block: Boolean) {
        val peerId = chat.peerId ?: return
        if (blockingBusy) return
        blockingBusy = true
        actionScope.launch {
            try {
                onBlockUser(peerId, block)
                blocked = block
                actionStatus = if (block) "${chat.title} blocked." else "${chat.title} unblocked."
                onRefreshChats()
            } catch (e: Exception) {
                actionStatus = e.message ?: if (block) "Could not block this contact." else "Could not unblock this contact."
            } finally {
                blockingBusy = false
            }
        }
    }

    fun submitReport(reason: String, details: String) {
        val peerId = chat.peerId ?: return
        if (reportSubmitting) return
        reportSubmitting = true
        reportError = null
        actionScope.launch {
            try {
                ChatPhase3Api.reportUser(context, peerId, reason, details.ifBlank { null }, chat.id)
                reportSubmitted = true
            } catch (e: Exception) {
                reportError = e.message ?: "The report could not be sent."
            } finally {
                reportSubmitting = false
            }
        }
    }

    fun sendRemoteImage(imageUrl: String, fileName: String) {
        if (sendingRemoteImage) return
        sendingRemoteImage = true
        actionScope.launch {
            try {
                ChatPhase3Api.sendImageUrl(context, chat.id, imageUrl, fileName)
                actionStatus = null
                onReloadMessages()
            } catch (e: Exception) {
                actionStatus = e.message ?: "The image could not be sent."
            } finally {
                sendingRemoteImage = false
            }
        }
    }
    Box(Modifier.fillMaxSize()) {
        WallpaperBackdrop(wallpaper)
        Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)
                .clip(RoundedCornerShape(30.dp))
                .background(FlopramPalette.elevatedSurface)
                .border(1.dp, FlopramPalette.divider, RoundedCornerShape(30.dp))
                .padding(horizontal = 6.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Filled.ArrowBack, contentDescription = "Back", tint = Color.White) }
            Box {
                Box(Modifier.size(42.dp).clip(CircleShape).background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))).clickable { if (chat.isGroup) showGroupInfo = true else showProfilePreview = true }, contentAlignment = Alignment.Center) {
                    Text(chat.title.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                    if (!peerAvatar.isNullOrBlank()) {
                        AsyncImage(
                            model = absoluteMediaUrl(peerAvatar),
                            contentDescription = "Profile picture",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize().clip(CircleShape)
                        )
                    }
                }
                if (peer?.online == true) {
                    Box(
                        Modifier.align(Alignment.BottomEnd).size(12.dp).clip(CircleShape)
                            .background(FlopramPalette.success)
                            .border(2.dp, FlopramPalette.background, CircleShape)
                    )
                }
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(chat.title, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.clickable { if (chat.isGroup) showGroupInfo = true else showProfilePreview = true })
                Text(
                    typingLabel ?: when {
                        chat.isGroup -> "Group conversation"
                        peer?.online == true -> "Online"
                        nativeLastSeenLabel(peer?.lastSeen) != null -> nativeLastSeenLabel(peer?.lastSeen)!!.replaceFirstChar { it.uppercase() }
                        chat.peerId != null -> "Offline · Tap to call"
                        else -> "Conversation"
                    },
                    color = if (peer?.online == true) FlopramPalette.success else FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    // 4.4.5 — the last-seen label used to wrap over three lines
                    // ("Last / seen / 14:38"); it is one line, ellipsised.
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = {
                    showSearch = !showSearch
                    if (!showSearch) searchQuery = ""
                }) {
                    Icon(
                        Icons.Filled.Search,
                        contentDescription = "Search messages",
                        tint = if (showSearch) FlopramPalette.accent else FlopramPalette.textSecondary
                    )
                }
                if (!chat.isGroup && chat.peerId != null) {
                    Box {
                        IconButton(onClick = { showCallMenu = true }) {
                            Icon(Icons.Filled.Call, contentDescription = "Call options", tint = FlopramPalette.primary)
                        }
                        DropdownMenu(
                            expanded = showCallMenu,
                            onDismissRequest = { showCallMenu = false }
                        ) {
                            DropdownMenuItem(
                                text = { Text("Voice call") },
                                leadingIcon = { Icon(Icons.Filled.Call, contentDescription = null) },
                                onClick = {
                                    showCallMenu = false
                                    onStartCall(CallMediaType.VOICE)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Video call") },
                                leadingIcon = { Icon(Icons.Filled.Videocam, contentDescription = null) },
                                onClick = {
                                    showCallMenu = false
                                    onStartCall(CallMediaType.VIDEO)
                                }
                            )
                        }
                    }
                    Spacer(Modifier.width(4.dp))
                }
                IconButton(onClick = { showConversationOptions = true }) { Icon(Icons.Filled.MoreHoriz, contentDescription = "Conversation options", tint = FlopramPalette.textSecondary) }
            }
        }
        if (showSearch) {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                singleLine = true,
                shape = FlopramFieldShape,
                placeholder = { Text("Search in conversation", color = FlopramPalette.textTertiary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                trailingIcon = {
                    if (searchQuery.isNotBlank()) {
                        IconButton(onClick = { searchQuery = "" }) {
                            Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = FlopramPalette.textSecondary)
                        }
                    } else {
                        TextButton(onClick = { showSearch = false }) { Text("Cancel", fontSize = 12.sp) }
                    }
                }
            )
            Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    when {
                        searching -> "Searching…"
                        searchError != null -> searchError.orEmpty()
                        searchQuery.isBlank() -> "Type to search this conversation"
                        else -> "${searchResults.size} result${if (searchResults.size == 1) "" else "s"}"
                    },
                    color = if (searchError != null) FlopramPalette.danger else FlopramPalette.textSecondary,
                    fontSize = 11.sp
                )
            }
        }
        if (!showSearch) {
        if (pinnedMessageId != null || !pinnedText.isNullOrBlank()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(FlopramPalette.primary.copy(alpha = 0.12f))
                    .border(1.dp, FlopramPalette.primary.copy(alpha = 0.22f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.PushPin, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text("Pinned message", color = FlopramPalette.accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        pinnedText ?: "Open the conversation to view it.",
                        color = FlopramPalette.textSecondary,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                if (pinnedMessageId != null) {
                    IconButton(onClick = {
                        val pinned = messages.firstOrNull { it.id == pinnedMessageId }
                        if (pinned != null) pinMessage(pinned)
                    }, modifier = Modifier.size(28.dp)) {
                        Icon(Icons.Filled.Close, contentDescription = "Unpin message", tint = FlopramPalette.textSecondary, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }
        // 4.4.6 Phase 3 — disappearing timer status, from the server value.
        if (disappearing > 0) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(FlopramPalette.primary.copy(alpha = 0.12f))
                    .border(1.dp, FlopramPalette.primary.copy(alpha = 0.22f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.Timer, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    "Disappearing messages are on — messages vanish after ${disappearingLabel(disappearing)}.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp
                )
            }
        }
        }
        if (showProfilePreview) {
            val peerContact = peer
            if (peerContact != null) {
                UserProfileSheet(
                    contact = peerContact,
                    accountId = account.id,
                    account = account,
                    commonGroups = commonGroups,
                    onMessage = { showProfilePreview = false },
                    onViewChannel = { userId ->
                        profileScope.launch {
                            profileActionError = null
                            try { onViewUserChannel(userId) }
                            catch (e: Exception) { profileActionError = e.message ?: "Could not open this user channel." }
                        }
                    },
                    onOpenChat = { group -> showProfilePreview = false; onOpenChat(group) },
                    onDismiss = { showProfilePreview = false }
                )
            }
        }
        if (showGroupInfo) {
            GroupInfoSheet(
                chatId = chat.id,
                accountId = account.id,
                account = account,
                contacts = contacts,
                onDismiss = { showGroupInfo = false },
                onChanged = { onRefreshChats() },
                onLeft = {
                    showGroupInfo = false
                    onRefreshChats()
                    onBack()
                },
                onReplyToStatus = onReplyToStatus,
                onOpenUpdatesGroups = onOpenUpdatesGroups
            )
        }
        if (showGroupSettings) {
            GroupSettingsSheet(chatId = chat.id, accountId = account.id,
                onDismiss = { showGroupSettings = false }, onChanged = onRefreshChats)
        }
        if (showGroupNotifications) {
            GroupNotificationsSheet(chatId = chat.id, chatTitle = chat.title, isMuted = chat.isMuted,
                onMutedChanged = { onRefreshChats() }, onDismiss = { showGroupNotifications = false })
        }
        if (showConversationOptions) {
            FlopramSheet(
                onDismissRequest = { showConversationOptions = false },
                title = "Conversation options"
            ) {
                FlopramActionRow("Search messages", Icons.Filled.Search, {
                    showConversationOptions = false
                    showSearch = true
                }, supporting = "Find messages in this conversation")
                FlopramActionRow("Polls", Icons.Filled.BarChart, {
                    showConversationOptions = false
                    showPollSheet = true
                }, supporting = "Ask a question and see live votes")
                FlopramActionRow("Chat wallpaper", Icons.Filled.Wallpaper, {
                    showConversationOptions = false
                    showWallpaperSheet = true
                }, supporting = wallpaperName(wallpaper))
                FlopramActionRow("Suggest smart replies", Icons.Filled.AutoAwesome, {
                    showConversationOptions = false
                    loadSuggestions()
                }, supporting = "Ask Flopram for reply ideas from this chat")
                // 4.4.6 Phase 3 — mute, media, disappearing, export, clear,
                // block, report. Each row calls a real route (see
                // NativeChatPhase3.kt); nothing here is decorative.
                FlopramActionRow(
                    if (muted) "Unmute conversation" else "Mute conversation",
                    if (muted) Icons.Filled.NotificationsOff else Icons.Filled.Notifications,
                    {
                        showConversationOptions = false
                        if (mutingBusy) return@FlopramActionRow
                        mutingBusy = true
                        actionScope.launch {
                            try {
                                ChatPhase3Api.setMuted(context, chat.id, !muted)
                                muted = !muted
                                actionStatus = if (muted) "Conversation muted." else "Conversation unmuted."
                                onRefreshChats()
                            } catch (e: Exception) {
                                actionStatus = e.message ?: "The mute setting could not be changed."
                            } finally {
                                mutingBusy = false
                            }
                        }
                    },
                    supporting = if (muted) "Muted · you will not be notified" else "Get notified about new messages"
                )
                FlopramActionRow("Media & documents", Icons.Filled.PermMedia, {
                    showConversationOptions = false
                    showMediaSheet = true
                }, supporting = "Photos, videos and voice notes in this chat")
                FlopramActionRow("Disappearing messages", Icons.Filled.Timer, {
                    showConversationOptions = false
                    showDisappearingSheet = true
                }, supporting = disappearingLabel(disappearing))
                FlopramActionRow(
                    "Export chat",
                    Icons.Filled.Download,
                    {
                        showConversationOptions = false
                        exportChat()
                    },
                    supporting = if (exportingChat) "Exporting…" else "Download this chat as JSON"
                )
                FlopramActionRow(
                    "Clear chat",
                    Icons.Filled.CleaningServices,
                    {
                        showConversationOptions = false
                        confirmClearChat = true
                    },
                    supporting = "Deletes every message for everyone",
                    destructive = true
                )
                if (!chat.isGroup && chat.peerId != null) {
                    FlopramActionRow(
                        if (blocked) "Unblock ${chat.title}" else "Block ${chat.title}",
                        Icons.Filled.Block,
                        {
                            showConversationOptions = false
                            if (blocked) setBlockedPeer(false) else confirmBlock = true
                        },
                        supporting = if (blocked) "Blocked · they cannot message you" else "They will not be able to message you",
                        destructive = !blocked
                    )
                    FlopramActionRow("Report ${chat.title}", Icons.Filled.Flag, {
                        showConversationOptions = false
                        reportSubmitted = false
                        reportError = null
                        showReportSheet = true
                    }, supporting = "Recorded for Flopram admin review")
                }
                FlopramActionRow(if (chat.isGroup) "Group information" else "View profile", Icons.Filled.Person, {
                    showConversationOptions = false
                    if (chat.isGroup) showGroupInfo = true else showProfilePreview = true
                })
                if (chat.isGroup) {
                    FlopramActionRow("Group updates", Icons.Filled.Groups, {
                        showConversationOptions = false
                        showGroupInfo = true
                    }, supporting = "Status posted inside this group")
                    FlopramActionRow("Group settings", Icons.Filled.Settings, {
                        showConversationOptions = false
                        showGroupSettings = true
                    }, supporting = "Who can send and edit")
                    FlopramActionRow("Group notifications", Icons.Filled.Notifications, {
                        showConversationOptions = false
                        showGroupNotifications = true
                    }, supporting = if (chat.isMuted) "Muted" else "Notified")
                }
                if (!chat.isGroup && chat.peerId != null) {
                    FlopramActionRow("Voice call", Icons.Filled.Call, {
                        showConversationOptions = false
                        onStartCall(CallMediaType.VOICE)
                    })
                    FlopramActionRow("Video call", Icons.Filled.Videocam, {
                        showConversationOptions = false
                        onStartCall(CallMediaType.VIDEO)
                    })
                }
                if (chat.isGroup) {
                    // 4.4.6 — group voice call (audio-only mesh). Group
                    // video is not offered: it is not implemented.
                    FlopramActionRow("Group voice call", Icons.Filled.Group, {
                        showConversationOptions = false
                        onStartGroupCall()
                    }, supporting = "Audio only")
                }
                FlopramActionRow("Share contact", Icons.Filled.Share, {
                    showConversationOptions = false
                    val share = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, buildString {
                            append(chat.title)
                            if (!peer?.username.isNullOrBlank()) append(" (@").append(peer?.username).append(")")
                        })
                    }
                    context.startActivity(Intent.createChooser(share, "Share contact"))
                })
            }
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp)) }
        actionStatus?.let { Text(it, color = FlopramPalette.warning, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp)) }
        val visibleMessages = if (searchQuery.isNotBlank()) searchResults else messages
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (searchQuery.isNotBlank() && !searching && searchError == null && searchResults.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        Text("No messages match \"${searchQuery.trim()}\"", color = FlopramPalette.textSecondary)
                    }
                }
            } else if (searchQuery.isBlank() && messages.isEmpty() && pendingMessages.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        Text("Start the conversation", color = FlopramPalette.textSecondary)
                    }
                }
            }
            items(visibleMessages, key = { it.id }) { message ->
                val mine = message.sender.equals(account.username, ignoreCase = true)
                val mediaUrl = message.fileUrl
                val bubbleShape = if (mine) RoundedCornerShape(18.dp, 18.dp, 6.dp, 18.dp) else RoundedCornerShape(18.dp, 18.dp, 18.dp, 6.dp)
                // 4.4.6 Phase 3 — swipe right on a bubble to reply.
                SwipeToReplyBox(onReply = { replyTo = message }) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
                    Column(
                        Modifier.widthIn(max = 300.dp).clip(bubbleShape)
                            .background(if (mine) FlopramPalette.primary else FlopramPalette.elevatedSurface)
                            .border(1.dp, if (mine) Color.Transparent else FlopramPalette.divider, bubbleShape)
                            .combinedClickable(
                                onClick = {},
                                onLongClick = { actionMessage = message }
                            )
                            .padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        if (!mine && chat.isGroup) Text(message.sender, color = FlopramPalette.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        if (!message.forwardedFrom.isNullOrBlank()) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Filled.Forward, contentDescription = null, tint = if (mine) Color.White.copy(alpha = 0.7f) else FlopramPalette.textSecondary, modifier = Modifier.size(11.dp))
                                Text("Forwarded from ${message.forwardedFrom}", color = if (mine) Color.White.copy(alpha = 0.7f) else FlopramPalette.textSecondary, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                        message.quotedStatus?.let { status ->
                            Row(
                                Modifier.fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0x33000000))
                                    .padding(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (!status.mediaUrl.isNullOrBlank()) {
                                    AsyncImage(
                                        model = absoluteMediaUrl(status.mediaUrl),
                                        contentDescription = "Quoted status media",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.size(42.dp).clip(RoundedCornerShape(7.dp))
                                    )
                                } else {
                                    Box(
                                        Modifier.size(42.dp).clip(RoundedCornerShape(7.dp))
                                            .background(runCatching { Color(android.graphics.Color.parseColor(status.backgroundColor ?: "#16a34a")) }.getOrDefault(FlopramPalette.accent)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text("S", color = Color.White, fontWeight = FontWeight.Bold)
                                    }
                                }
                                Spacer(Modifier.width(9.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        "${status.username} · status",
                                        color = FlopramPalette.accent,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        when {
                                            status.mediaType.equals("video", true) -> "Video status"
                                            !status.mediaUrl.isNullOrBlank() -> "Photo status"
                                            else -> status.text ?: "Status update"
                                        },
                                        color = FlopramPalette.textSecondary,
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                        if (message.replyToId != null) {
                            Column(
                                Modifier.fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(Color(0x33000000))
                                    .padding(horizontal = 8.dp, vertical = 5.dp)
                            ) {
                                Text(
                                    message.replyToSender ?: "Reply",
                                    color = FlopramPalette.accent,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    message.replyToText ?: "Original message",
                                    color = FlopramPalette.textSecondary,
                                    fontSize = 11.sp,
                                    maxLines = 2
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                        ViewOnceContent(
                            message = message,
                            mine = mine,
                            onRevealed = { onReloadMessages() }
                        ) {
                            when {
                                message.type == "payment" && message.paymentAmount != null -> {
                                    PaymentMessageCard(message = message, mine = mine)
                                }
                                message.type == "location" && message.locationLat != null -> {
                                    LocationMessageCard(message = message, mine = mine)
                                }
                                message.type == "contact" && message.contactName != null -> {
                                    ContactMessageCard(message = message, mine = mine)
                                }
                                mediaUrl != null && message.type.equals("image", true) -> {
                                    AsyncImage(
                                        model = absoluteMediaUrl(mediaUrl),
                                        contentDescription = message.fileName ?: "Shared image",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.widthIn(max = 240.dp).heightIn(max = 260.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .clickable { viewerUrl = absoluteMediaUrl(mediaUrl) }
                                    )
                                    TextButton(onClick = {
                                        val downloadUrl = absoluteMediaUrl(mediaUrl)
                                        val fileName = message.fileName ?: "flopram-image.jpg"
                                        if (Build.VERSION.SDK_INT <= 28 &&
                                            ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED
                                        ) {
                                            pendingDownload = downloadUrl to fileName
                                            storagePermission.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                                        } else {
                                            startNativeAttachmentDownload(context, downloadUrl, fileName)
                                            actionStatus = "Image saving to Downloads."
                                        }
                                    }) {
                                        Text("Save image", color = FlopramPalette.accent, fontSize = 11.sp)
                                    }
                                    if (message.text.isNotBlank() && message.text != "[Attachment]") {
                                        Text(message.text, color = Color.White, fontSize = 14.sp)
                                    }
                                }
                                message.fileUrl != null && message.type.equals("video", true) -> {
                                    InlineMessageVideo(absoluteMediaUrl(message.fileUrl))
                                    if (message.text.isNotBlank() && message.text != "[Attachment]") {
                                        Text(message.text, color = Color.White, fontSize = 14.sp)
                                    }
                                }
                                message.fileUrl != null && message.type.equals("audio", true) -> {
                                    VoiceNoteBubble(
                                        url = absoluteMediaUrl(message.fileUrl),
                                        durationSeconds = message.voiceDuration ?: message.duration,
                                        waveform = message.voiceWaveform,
                                        primaryText = Color.White,
                                        secondaryText = Color.White.copy(alpha = 0.72f),
                                        accent = Color.White
                                    )
                                }
                                mediaUrl != null -> {
                                    Row(
                                        Modifier.clip(RoundedCornerShape(12.dp)).background(Color(0x33101827))
                                            .clickable {
                                                val downloadUrl = absoluteMediaUrl(message.fileUrl!!)
                                                val fileName = message.fileName ?: "flopram-file"
                                                if (Build.VERSION.SDK_INT <= 28 &&
                                                    ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED
                                                ) {
                                                    pendingDownload = downloadUrl to fileName
                                                    storagePermission.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                                                } else {
                                                    startNativeAttachmentDownload(context, downloadUrl, fileName)
                                                    actionStatus = "Download started. Find the file in Downloads or in your notification shade."
                                                }
                                            }.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Filled.AttachFile, contentDescription = null, tint = FlopramPalette.accent)
                                        Spacer(Modifier.width(8.dp))
                                        Column {
                                            Text(message.fileName ?: "Shared file", color = Color.White, fontSize = 14.sp)
                                            Text(message.fileSize?.let { "${it / 1024} KB · Tap to open" } ?: "Tap to open",
                                                color = FlopramPalette.textSecondary, fontSize = 11.sp)
                                        }
                                    }
                                }
                                message.text.isNotBlank() && message.text != "[Attachment]" -> {
                                    Text(message.text, color = Color.White, fontSize = 15.sp)
                                }
                                else -> Text("Unsupported attachment", color = Color.White, fontSize = 13.sp)
                            }
                        }
                        // 4.4.6 Phase 3 — link preview, fetched lazily and
                        // never blocking; nothing renders when unavailable
                        // or when the user disabled link previews.
                        if (message.type in listOf("text", "image", "video")) {
                            firstLinkInText(message.text)?.let { url ->
                                Spacer(Modifier.height(6.dp))
                                ChatLinkPreview(url = url, linkPreviewsDisabled = account.linkPreviewsDisabled)
                            }
                        }
                        Row(
                            Modifier.align(Alignment.End),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            if (message.isStarred || message.id in starredIds) {
                                Icon(Icons.Filled.Star, contentDescription = "Starred", tint = Color(0xFFFFD166), modifier = Modifier.size(10.dp))
                            }
                            if (message.edited) {
                                Text("edited", color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            }
                            if (mine) {
                                val read = message.readBy.isNotEmpty()
                                val delivered = message.delivered
                                Icon(
                                    if (read || delivered) Icons.Filled.DoneAll else Icons.Filled.Done,
                                    contentDescription = when { read -> "Read"; delivered -> "Delivered"; else -> "Sent" },
                                    tint = when { read -> FlopramPalette.accent; delivered -> Color.White.copy(alpha = 0.85f); else -> Color.White.copy(alpha = 0.6f) },
                                    modifier = Modifier.size(13.dp)
                                )
                            }
                            Text(message.time, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                        }
                        MessageReactionsRow(
                            message = message,
                            accountId = account.id,
                            onReact = { emoji -> reactTo(message, emoji) }
                        )
                    }
                }
                }
            }
            if (searchQuery.isBlank()) {
                items(pendingMessages, key = { it.optString("id") }) { pending ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text(
                            "Waiting to send: " + pending.optString("text"),
                            color = Color(0xFFFFD48A),
                            modifier = Modifier.clip(RoundedCornerShape(16.dp)).background(Color(0xFF352B19)).padding(12.dp)
                        )
                    }
                }
            }
        }
        if (pendingMessages.isNotEmpty() && searchQuery.isBlank()) {
            TextButton(onClick = onRetryPending, modifier = Modifier.align(Alignment.End)) { Text("Retry pending messages") }
        }
        if (suggesting) {
            Text(
                "Suggesting replies…",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp,
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 2.dp)
            )
        }
        if (sendingRemoteImage) {
            Text(
                "Sending image…",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp,
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 2.dp)
            )
        }
        if (suggestions.isNotEmpty()) {
            Row(
                Modifier.fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                suggestions.forEach { suggestion ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = FlopramPalette.elevatedSurface,
                        modifier = Modifier.clickable {
                            onDraft(suggestion)
                            suggestions = emptyList()
                        }
                    ) {
                        Text(
                            suggestion,
                            color = FlopramPalette.textPrimary,
                            fontSize = 13.sp,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp)
                        )
                    }
                }
            }
        }
        replyTo?.let { reply ->
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Replying to ${reply.sender}", color = FlopramPalette.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(reply.text, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton(onClick = { replyTo = null }) {
                    Icon(Icons.Filled.Close, contentDescription = "Cancel reply", tint = FlopramPalette.textSecondary)
                }
            }
        }
        if (sendViewOnce) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0x3322D3EE))
                    .padding(horizontal = 10.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.Lock, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    "View-once is on. The next text is hidden until the recipient opens it.",
                    color = FlopramPalette.textPrimary,
                    fontSize = 11.sp,
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = { sendViewOnce = false }) {
                    Text("Turn off", color = FlopramPalette.accent, fontSize = 11.sp)
                }
            }
        }
        recordError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 16.dp)) }
        // 4.4.6 Phase 3 — camera permission rationale, with a way to the
        // system settings when the user has denied it before.
        if (cameraRationale) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(FlopramPalette.elevatedSurface)
                    .border(1.dp, FlopramPalette.divider, RoundedCornerShape(12.dp))
                    .padding(horizontal = 10.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "Camera access is needed to take a photo in this chat.",
                    color = FlopramPalette.textPrimary,
                    fontSize = 11.sp,
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = {
                    cameraRationale = false
                    runCatching {
                        context.startActivity(
                            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                        )
                    }
                }) {
                    Text("Open settings", color = FlopramPalette.accent, fontSize = 11.sp)
                }
                TextButton(onClick = { cameraRationale = false }) {
                    Text("Dismiss", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                }
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box {
                IconButton(onClick = { showAttachmentOptions = true }, enabled = !busy && !isRecording) {
                    Icon(Icons.Filled.Add, contentDescription = "Open attachments and tools", tint = FlopramPalette.textSecondary)
                }
                DropdownMenu(
                    expanded = showAttachmentOptions,
                    onDismissRequest = { showAttachmentOptions = false },
                    modifier = Modifier.width(292.dp).heightIn(max = 480.dp)
                ) {
                    Column(
                        Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(24.dp))
                            .background(Color(0xFF292A2D))
                            .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(24.dp))
                            .padding(vertical = 8.dp)
                    ) {
                        Text(
                            "Add to Flopram",
                            color = Color.White,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 9.dp)
                        )
                        ComposerDropdownItem("Camera", Icons.Filled.PhotoCamera, "Take a photo or video") {
                            showAttachmentOptions = false
                            requestCamera()
                        }
                        ComposerDropdownItem("Photos", Icons.Filled.Image, "Choose from your gallery") {
                            showAttachmentOptions = false
                            visualMediaPicker.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        }
                        ComposerDropdownItem("Files", Icons.Filled.InsertDriveFile, "Attach a document or file") {
                            showAttachmentOptions = false
                            attachmentPicker.launch("*/*")
                        }
                        ComposerDropdownItem("Plugins", Icons.Filled.Extension, "Explore Flopram tools") {
                            showAttachmentOptions = false
                            onOpenExplore()
                        }
                        ComposerDropdownItem("Think harder", Icons.Filled.AutoAwesome, "Continue with Flopram AI") {
                            showAttachmentOptions = false
                            onOpenAi()
                        }
                        HorizontalDivider(color = Color.White.copy(alpha = 0.10f), modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp))
                        Text(
                            "More actions",
                            color = Color.White.copy(alpha = 0.55f),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 5.dp)
                        )
                        ComposerDropdownItem("Video", Icons.Filled.Videocam, "Share a video") {
                            showAttachmentOptions = false
                            visualMediaPicker.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                        }
                        ComposerDropdownItem("Voice note", Icons.Filled.Mic, "Record audio") {
                            showAttachmentOptions = false
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) beginVoiceRecording()
                            else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                        }
                        ComposerDropdownItem("View once", Icons.Filled.Lock, if (sendViewOnce) "On · next text disappears after viewing" else "Hide the next text until opened") {
                            showAttachmentOptions = false
                            sendViewOnce = !sendViewOnce
                        }
                        ComposerDropdownItem("Location", Icons.Filled.LocationOn, "Share your current position") {
                            showAttachmentOptions = false
                            if (
                                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                            ) shareCurrentLocation() else locationPermission.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                        }
                        ComposerDropdownItem("Contact", Icons.Filled.Person, "Share a Flopram contact") {
                            showAttachmentOptions = false
                            showContactSheet = true
                        }
                        ComposerDropdownItem("Poll", Icons.Filled.BarChart, "Ask a question and collect votes") {
                            showAttachmentOptions = false
                            showPollSheet = true
                        }
                        ComposerDropdownItem("Payment", Icons.Filled.AccountBalanceWallet, "Send money in this conversation") {
                            showAttachmentOptions = false
                            showPaymentSheet = true
                        }
                        ComposerDropdownItem("Schedule message", Icons.Filled.Schedule, "Write now, deliver later") {
                            showAttachmentOptions = false
                            showScheduleSheet = true
                        }
                    }
                }
            }
            IconButton(onClick = { showEmojiPicker = true }, enabled = !busy && !isRecording) {
                Icon(Icons.Filled.EmojiEmotions, contentDescription = "Emoji, GIFs and stickers", tint = FlopramPalette.textSecondary)
            }
            OutlinedTextField(
                value = draft,
                onValueChange = onDraft,
                modifier = Modifier.weight(1f).heightIn(max = 120.dp),
                minLines = 1,
                maxLines = 4,
                placeholder = { Text("Message", color = FlopramPalette.textSecondary) },
                shape = RoundedCornerShape(20.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                    focusedBorderColor = Color.Transparent, unfocusedBorderColor = Color.Transparent,
                    focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent
                )
            )
            Spacer(Modifier.width(8.dp))
            if (isRecording) {
                VoiceRecordingWaveform(
                    amplitude = recordingAmplitude,
                    modifier = Modifier.weight(1f).height(34.dp)
                )
                Text(
                    "%d:%02d".format(recordingElapsedSeconds / 60, recordingElapsedSeconds % 60),
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 5.dp)
                )
                TextButton(onClick = { cancelVoiceRecording() }, enabled = !busy) {
                    Text("Cancel", color = FlopramPalette.danger, fontSize = 12.sp)
                }
                FlopramRoundButton(icon = Icons.Filled.Stop, contentDescription = "Stop and send voice note", onClick = { finishVoiceRecording() }, enabled = !busy, containerColor = FlopramPalette.danger)
            } else if (draft.isBlank()) {
                Box(
                    Modifier.size(48.dp)
                        .clip(CircleShape)
                        .background(FlopramPalette.primary)
                        .pointerInput(Unit) {
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                val longPress = awaitLongPressOrCancellation(down.id)
                                if (longPress != null) {
                                    if (!busy && ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                        beginVoiceRecording()
                                    } else if (!busy) {
                                        microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                    waitForUpOrCancellation()
                                    if (isRecording) finishVoiceRecording()
                                } else {
                                    if (busy) return@awaitEachGesture
                                    if (isRecording) {
                                        finishVoiceRecording()
                                    } else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                        beginVoiceRecording()
                                    } else {
                                        microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                            }
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Filled.Mic, contentDescription = "Hold to record and release to send; tap to start, tap again to send", tint = Color.White)
                }
            } else {
                FlopramRoundButton(
                    icon = Icons.Filled.Send,
                    contentDescription = "Send message",
                    onClick = {
                        if (sendViewOnce) {
                            val text = draft.trim()
                            if (text.isBlank() || viewOnceBusy) return@FlopramRoundButton
                            val replyId = replyTo?.id
                            actionScope.launch {
                                viewOnceBusy = true
                                try {
                                    RichMessagesApi.sendText(context, chat.id, text, replyId, viewOnce = true)
                                    onDraft("")
                                    replyTo = null
                                    sendViewOnce = false
                                    actionStatus = null
                                    onReloadMessages()
                                } catch (e: Exception) {
                                    actionStatus = e.message ?: "The view-once message could not be sent."
                                } finally {
                                    viewOnceBusy = false
                                }
                            }
                        } else {
                            onSend(replyTo?.id)
                            replyTo = null
                        }
                    },
                    enabled = draft.isNotBlank() && !viewOnceBusy,
                    loading = viewOnceBusy
                )
            }
        }
        if (showPaymentSheet) {
            PaymentComposerSheet(
                chat = chat,
                accountId = account.id,
                onDismiss = { showPaymentSheet = false },
                onSent = {
                    showPaymentSheet = false
                    actionStatus = "Payment sent."
                    onReloadMessages()
                }
            )
        }
        if (showContactSheet) {
            ContactShareSheet(
                contacts = contacts,
                onDismiss = { showContactSheet = false },
                onShare = { contact ->
                    showContactSheet = false
                    actionScope.launch {
                        try {
                            RichMessagesApi.sendContact(context, chat.id, contact.username, "")
                            actionStatus = "Contact shared."
                            onReloadMessages()
                        } catch (e: Exception) {
                            actionStatus = e.message ?: "The contact could not be shared."
                        }
                    }
                }
            )
        }
        if (showPollSheet) {
            PollsSheet(
                chatId = chat.id,
                currentUserId = account.id,
                onDismiss = { showPollSheet = false }
            )
        }
        if (showWallpaperSheet) {
            ChatWallpaperSheet(
                chatId = chat.id,
                current = wallpaper,
                onDismiss = { showWallpaperSheet = false },
                onSaved = { value ->
                    wallpaper = value
                    onRefreshChats()
                }
            )
        }
        // 4.4.6 Phase 3 — clear/block confirmations and picker sheets.
        if (confirmClearChat) {
            FlopramDialog(
                title = "Clear this chat?",
                message = "This deletes every message in this chat for everyone and cannot be undone.",
                onDismissRequest = { if (!clearingChat) confirmClearChat = false },
                confirmLabel = if (clearingChat) "Clearing…" else "Clear chat",
                onConfirm = {
                    confirmClearChat = false
                    clearingChat = true
                    actionScope.launch {
                        try {
                            ChatPhase3Api.clearChat(context, chat.id)
                            actionStatus = "Chat cleared."
                            onReloadMessages()
                            onRefreshChats()
                        } catch (e: Exception) {
                            actionStatus = e.message ?: "The chat could not be cleared."
                        } finally {
                            clearingChat = false
                        }
                    }
                },
                destructive = true,
                confirmEnabled = !clearingChat
            )
        }
        if (confirmBlock && chat.peerId != null) {
            FlopramDialog(
                title = "Block ${chat.title}?",
                message = "They will not be able to message you, and you will not be able to message them. You can unblock them later from this menu or from Privacy settings.",
                onDismissRequest = { if (!blockingBusy) confirmBlock = false },
                confirmLabel = "Block",
                onConfirm = {
                    confirmBlock = false
                    setBlockedPeer(true)
                },
                destructive = true,
                confirmEnabled = !blockingBusy
            )
        }
        if (showGifPicker) {
            GifPickerSheet(
                onDismiss = { showGifPicker = false },
                onPick = { gif ->
                    showGifPicker = false
                    sendRemoteImage(gif.url, "flopram-gif-${gif.id}.gif")
                },
                onPickFromDevice = {
                    showGifPicker = false
                    ownGifPicker.launch("image/gif")
                }
            )
        }
        if (showStickerPicker) {
            StickerPickerSheet(
                onDismiss = { showStickerPicker = false },
                onPick = { sticker ->
                    showStickerPicker = false
                    val fileName = sticker.imageUrl.substringAfterLast('/').takeIf { it.isNotBlank() } ?: "sticker.png"
                    sendRemoteImage(sticker.imageUrl, fileName)
                },
                onCreateFromPhoto = {
                    showStickerPicker = false
                    ownStickerPicker.launch("image/*")
                }
            )
        }
        if (showMediaSheet) {
            ChatMediaSheet(
                chatId = chat.id,
                onDismiss = { showMediaSheet = false },
                onViewImage = { url ->
                    showMediaSheet = false
                    viewerUrl = url
                },
                onDownload = { url, fileName ->
                    startNativeAttachmentDownload(context, url, fileName)
                    actionStatus = "Download started. Find the file in Downloads or in your notification shade."
                }
            )
        }
        if (showDisappearingSheet) {
            DisappearingMessagesSheet(
                chatId = chat.id,
                currentSeconds = disappearing,
                onDismiss = { showDisappearingSheet = false },
                onSaved = { saved ->
                    disappearing = saved
                    actionStatus = if (saved == 0) "Disappearing messages off." else "Messages will disappear after ${disappearingLabel(saved)}."
                    onRefreshChats()
                }
            )
        }
        if (showReportSheet && chat.peerId != null) {
            ReportUserSheet(
                peerName = chat.title,
                onDismiss = { showReportSheet = false },
                onSubmit = { reason, details -> submitReport(reason, details) },
                submitting = reportSubmitting,
                submitError = reportError,
                submitted = reportSubmitted
            )
        }
        showInfoMessage?.let { infoMessage ->
            MessageInfoSheet(
                message = infoMessage,
                contacts = contacts,
                onDismiss = { showInfoMessage = null }
            )
        }
        viewerUrl?.let { url ->
            FullScreenImageViewer(url = url, onDismiss = { viewerUrl = null })
        }
        if (showScheduleSheet) {
            ScheduleMessageSheet(
                chatId = chat.id,
                onDismiss = { showScheduleSheet = false },
                onScheduled = {
                    showScheduleSheet = false
                    actionStatus = "Message scheduled."
                }
            )
        }
        actionMessage?.let { message ->
            MessageActionsDialog(
                message = message,
                accountId = account.id,
                isPinned = pinnedMessageId == message.id,
                onDismiss = { actionMessage = null },
                onReact = { emoji ->
                    reactTo(message, emoji)
                    actionMessage = null
                },
                onReply = {
                    replyTo = message
                    actionMessage = null
                },
                onEdit = {
                    editDraft = message.text
                    editingMessage = message
                    actionMessage = null
                },
                onForward = {
                    forwardingMessage = message
                    actionMessage = null
                },
                onStar = {
                    starMessage(message)
                    actionMessage = null
                },
                onPin = {
                    pinMessage(message)
                    actionMessage = null
                },
                onDeleteForMe = {
                    deleteMessage(message, forEveryone = false)
                    actionMessage = null
                },
                onDeleteForEveryone = {
                    actionMessage = null
                    confirmDeleteEveryone = message
                },
                onInfo = {
                    showInfoMessage = message
                    actionMessage = null
                }
            )
        }
        editingMessage?.let { message ->
            FlopramDialog(
                title = "Edit message",
                onDismissRequest = { if (!actionRunning) editingMessage = null },
                confirmLabel = if (actionRunning) "Saving…" else "Save",
                onConfirm = { editMessage(message, editDraft) },
                confirmEnabled = editDraft.isNotBlank() && !actionRunning
            ) {
                OutlinedTextField(
                    value = editDraft,
                    onValueChange = { editDraft = it },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("Message", color = FlopramPalette.textSecondary) },
                    shape = RoundedCornerShape(14.dp),
                    minLines = 3,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = FlopramPalette.textPrimary,
                        unfocusedTextColor = FlopramPalette.textPrimary,
                        focusedBorderColor = FlopramPalette.primary,
                        unfocusedBorderColor = FlopramPalette.divider
                    )
                )
            }
        }
        forwardingMessage?.let { message ->
            var selected by remember(message.id) { mutableStateOf(setOf<String>()) }
            FlopramSheet(onDismissRequest = { if (!actionRunning) forwardingMessage = null }) {
                Text(
                    "Forward message",
                    color = FlopramPalette.textPrimary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(start = 4.dp, bottom = 2.dp)
                )
                Text(
                    "Choose one or more conversations.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
                )
                Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                    allChats.filter { it.id != chat.id }.forEach { target ->
                        val checked = target.id in selected
                        Row(
                            Modifier.fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable {
                                    selected = if (checked) selected - target.id else selected + target.id
                                }
                                .padding(horizontal = 6.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            FlopramAvatar(target.avatar, target.title, 36.dp)
                            Spacer(Modifier.width(10.dp))
                            Text(
                                target.title,
                                color = FlopramPalette.textPrimary,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            Checkbox(
                                checked = checked,
                                onCheckedChange = { on ->
                                    selected = if (on) selected + target.id else selected - target.id
                                },
                                colors = CheckboxDefaults.colors(
                                    checkedColor = FlopramPalette.primary,
                                    uncheckedColor = FlopramPalette.textSecondary
                                )
                            )
                        }
                    }
                    if (allChats.none { it.id != chat.id }) {
                        Text(
                            "No other conversations yet.",
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = {
                        if (!actionRunning) forwardMessage(message, selected.toList())
                    }, enabled = selected.isNotEmpty() && !actionRunning) {
                        Text(
                            if (actionRunning) "Forwarding…" else "Forward" + if (selected.size > 1) " (${selected.size})" else "",
                            color = if (selected.isEmpty()) FlopramPalette.textTertiary else FlopramPalette.primary,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
        confirmDeleteEveryone?.let { message ->
            FlopramDialog(
                title = "Delete for everyone?",
                message = "This removes the message for every member of this chat and cannot be undone.",
                onDismissRequest = { confirmDeleteEveryone = null },
                confirmLabel = "Delete",
                onConfirm = {
                    confirmDeleteEveryone = null
                    deleteMessage(message, forEveryone = true)
                },
                destructive = true
            )
        }
        editorUri?.let { uri ->
            ImageEditorDialog(
                sourceUri = uri,
                onCancel = { editorUri = null },
                onDone = { edited ->
                    editorUri = null
                    onSendAttachment(edited)
                }
            )
        }
        videoEditorUri?.let { uri ->
            VideoEditorDialog(
                sourceUri = uri,
                onCancel = { videoEditorUri = null },
                onDone = { edited ->
                    videoEditorUri = null
                    onSendAttachment(edited)
                }
            )
        }
    }
    }
    if (showEmojiPicker) {
        val emojiChoices = listOf(
            "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣",
            "😊", "😇", "🙂", "🙃", "😉", "😍", "🥰", "😘",
            "😗", "😙", "😚", "🤗", "🤩", "🤔", "🫡", "😎",
            "🥳", "😭", "🥹", "😢", "😡", "🤯", "😴", "🤒",
            "👍", "👎", "👏", "🙌", "🙏", "🤝", "💪", "👋",
            "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍",
            "💔", "💕", "💞", "💯", "🔥", "✨", "🎉", "🎊",
            "🌹", "🌸", "🌈", "⭐", "☀️", "🌙", "⚡", "☕",
            "🍕", "🍔", "🍟", "🍰", "🍓", "🍉", "🥑", "🍫",
            "⚽", "🏀", "🎮", "🎵", "🚀", "✈️", "🚗", "🏆"
        )
        Dialog(onDismissRequest = { showEmojiPicker = false }) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp))
                    .background(FlopramPalette.elevatedSurface).padding(16.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Media", color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = {
                        showEmojiPicker = false
                        showGifPicker = true
                    }) { Text("GIFs", color = FlopramPalette.accent) }
                    TextButton(onClick = {
                        showEmojiPicker = false
                        showStickerPicker = true
                    }) { Text("Stickers", color = FlopramPalette.accent) }
                    IconButton(onClick = { showEmojiPicker = false }) {
                        Icon(Icons.Filled.Close, contentDescription = "Close emoji picker", tint = FlopramPalette.textSecondary)
                    }
                }
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(emojiChoices.chunked(8)) { row ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                            row.forEach { emoji ->
                                Text(
                                    emoji,
                                    fontSize = 25.sp,
                                    modifier = Modifier.clickable {
                                        onDraft(draft + emoji)
                                        showEmojiPicker = false
                                    }.padding(vertical = 9.dp, horizontal = 5.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

}

@Composable
private fun ComposerDropdownItem(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    supporting: String,
    onClick: () -> Unit
) {
    DropdownMenuItem(
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(label, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Text(supporting, color = Color(0xFFB8B8BC), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        },
        leadingIcon = {
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(Color(0xFF34363A)),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
            }
        },
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 6.dp)
    )
}

private fun startNativeAttachmentDownload(context: Context, url: String, fileName: String) {
    runCatching {
        val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").take(120).ifBlank { "flopram-file" }
        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle(fileName)
            .setDescription("Saving to your Downloads folder")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName)
        val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        manager.enqueue(request)
        Toast.makeText(context, "Download started · Find it in Downloads", Toast.LENGTH_LONG).show()
    }.onFailure {
        Toast.makeText(context, "Could not start this download: ${it.message}", Toast.LENGTH_LONG).show()
    }
}

@Suppress("DEPRECATION")
private fun createNativeMediaRecorder(context: Context): MediaRecorder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()

@Composable
private fun InlineMessageVideo(url: String) {
    val context = LocalContext.current
    val rates = listOf(1f, 1.25f, 1.5f, 2f, 0.5f)
    var rateIndex by remember(url) { mutableIntStateOf(0) }
    var fullscreen by remember(url) { mutableStateOf(false) }
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
        }
    }
    DisposableEffect(player) { onDispose { player.release() } }
    val controls: @Composable (Boolean) -> Unit = { expanded ->
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TextButton(onClick = { player.seekTo((player.currentPosition - 10_000L).coerceAtLeast(0L)) }) {
                Text("−10s", color = FlopramPalette.textPrimary, fontSize = 11.sp)
            }
            TextButton(onClick = {
                rateIndex = (rateIndex + 1) % rates.size
                player.setPlaybackSpeed(rates[rateIndex])
            }) {
                Text("${rates[rateIndex]}×", color = FlopramPalette.accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
            TextButton(onClick = {
                val duration = player.duration.takeIf { it > 0L } ?: Long.MAX_VALUE
                player.seekTo((player.currentPosition + 10_000L).coerceAtMost(duration))
            }) {
                Text("+10s", color = FlopramPalette.textPrimary, fontSize = 11.sp)
            }
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { fullscreen = !fullscreen }) {
                Text(if (expanded) "Close full screen" else "Full screen", color = FlopramPalette.textPrimary, fontSize = 11.sp)
            }
            TextButton(onClick = {
                startNativeAttachmentDownload(context, url, "flopram-video-${System.currentTimeMillis()}.mp4")
                Toast.makeText(context, "Video saved to Downloads.", Toast.LENGTH_SHORT).show()
            }) {
                Text("Save", color = FlopramPalette.accent, fontSize = 11.sp)
            }
        }
    }
    Column(Modifier.widthIn(max = 300.dp)) {
        AndroidView(
            modifier = Modifier.fillMaxWidth().height(210.dp).clip(RoundedCornerShape(12.dp)),
            factory = { viewContext -> PlayerView(viewContext).apply { this.player = player; useController = true } },
            update = { view -> if (view.player !== player) view.player = player }
        )
        controls(false)
    }
    if (fullscreen) {
        Dialog(onDismissRequest = { fullscreen = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Surface(Modifier.fillMaxSize(), color = Color.Black) {
                Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center) {
                    AndroidView(
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        factory = { viewContext -> PlayerView(viewContext).apply { this.player = player; useController = true } },
                        update = { view -> if (view.player !== player) view.player = player }
                    )
                    controls(true)
                }
            }
        }
    }
}

@Composable
private fun HomeScreen(
    account: Account,
    chats: List<NativeChat>,
    statusGroups: List<NativeStatusGroup>,
    callHistory: List<NativeCallRecord>,
    onTab: (MainTab) -> Unit,
    onOpenUpdates: () -> Unit,
    onOpenContext: (String) -> Unit,
    onOpenChat: (NativeChat) -> Unit,
    onOpenNewChat: () -> Unit,
    catalogueProducts: List<CatalogueProduct> = emptyList(),
    catalogueLoading: Boolean = false,
    onOpenCatalogueProduct: (CatalogueProduct) -> Unit = {}
) {
    // 4.4.6 — Smart Display removed entirely (greeting + headline +
    // UNREAD/UPDATES/MISSED metrics). The unread / unviewed / missed counts
    // still exist where they are used: the dock badges, computed in
    // FlopramMainShell from chats / statusGroups / callHistory.
    val otherStatuses = statusGroups.filter { !it.isMine }
    val firstName = account.username.trim().substringBefore(" ").ifBlank { "there" }
    val hour = java.time.LocalTime.now().hour
    val greeting = when {
        hour < 12 -> "Good morning"
        hour < 17 -> "Good afternoon"
        else -> "Good evening"
    }
    val dateLine = java.text.SimpleDateFormat("EEEE d MMMM", java.util.Locale.getDefault())
        .format(java.util.Date())
    val continueChats = remember(chats) {
        chats.filter { it.preview.isNotBlank() && it.preview != "No messages yet" }
            .sortedWith(compareByDescending<NativeChat> { it.unreadCount }.thenByDescending { it.updatedAt })
            .take(4)
    }
    // 4.4.6 — Catalogues Display: the real-backend home catalogue, grouped
    // per business. Products carry a kind (PRODUCT / SERVICE) but no
    // category, so the filter chips are All / Products / Services.
    var catalogueKindFilter by remember { mutableStateOf("") }
    val groupedCatalogue = remember(catalogueProducts, catalogueKindFilter) {
        catalogueProducts
            .filter { catalogueKindFilter.isBlank() || it.kind == catalogueKindFilter }
            .groupBy { it.businessUserId }
            .entries.sortedBy { it.value.firstOrNull()?.businessName.orEmpty() }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 22.dp, end = 22.dp, top = 8.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        item {
            Column {
                Text(
                    "$greeting, $firstName",
                    color = FlopramPalette.textPrimary,
                    fontSize = 29.sp,
                    lineHeight = 35.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(dateLine, color = FlopramPalette.textSecondary, fontSize = 15.sp)
            }
        }
        item {
            // 4.4.6 — Catalogues Display, promoted to the top of Home (was a
            // flat strip at the bottom). Same data, loader and Room cache as
            // 4.4.5 (MainActivity home-catalogue LaunchedEffect, 8 peers /
            // 3 products each / max 12, cached first). Tapping a product or
            // "View catalogue" opens that business's sheet in Discover.
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("CATALOGUES", color = FlopramPalette.textSecondary, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(7.dp)
                ) {
                    listOf("" to "All", "PRODUCT" to "Products", "SERVICE" to "Services").forEach { (kind, label) ->
                        val selected = catalogueKindFilter == kind
                        Box(
                            Modifier.clip(FlopramPillShape)
                                .background(if (selected) FlopramPalette.textPrimary else FlopramPalette.surface)
                                .clickable { catalogueKindFilter = kind }
                                .padding(horizontal = 15.dp, vertical = 7.dp)
                        ) {
                            Text(
                                label,
                                color = if (selected) FlopramPalette.background else FlopramPalette.textSecondary,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
                if (catalogueLoading && catalogueProducts.isEmpty()) {
                    Text("Loading products…", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                } else if (catalogueProducts.isEmpty()) {
                    Column(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(FlopramPalette.elevatedSurface)
                            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text("No products here yet", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("Start a chat with a business to see their catalogue products here.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                    }
                } else if (groupedCatalogue.isEmpty()) {
                    Text(
                        "No " + (if (catalogueKindFilter == "SERVICE") "services" else "products") + " here yet.",
                        color = FlopramPalette.textSecondary, fontSize = 13.sp
                    )
                } else {
                    groupedCatalogue.forEach { (_, products) ->
                        val businessName = products.first().businessName
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    Modifier.size(30.dp).clip(CircleShape).background(FlopramPalette.surface),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(businessName.take(1).uppercase(), color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                }
                                Spacer(Modifier.width(10.dp))
                                Text(businessName, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                TextButton(onClick = { onOpenCatalogueProduct(products.first()) }, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
                                    Text("View catalogue  →", color = FlopramPalette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            Row(
                                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                products.forEach { product ->
                                    CatalogueProductCard(product) { onOpenCatalogueProduct(product) }
                                }
                            }
                        }
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("UPDATES", color = FlopramPalette.textSecondary, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = onOpenUpdates, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
                        Text("See all  →", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    }
                }
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(17.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.width(78.dp).clickable(onClick = onOpenUpdates)
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            StatusAvatar(account.avatar, account.username, viewed = true, size = 68)
                            Box(
                                Modifier.align(Alignment.BottomEnd).size(24.dp).clip(CircleShape)
                                    .background(FlopramPalette.primary)
                                    .border(2.dp, FlopramPalette.background, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Filled.Add, contentDescription = "Add status", tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        Text("My status", color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 1)
                    }
                    otherStatuses.forEach { group ->
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.width(78.dp).clickable(onClick = onOpenUpdates)
                        ) {
                            StatusAvatar(group.avatar, group.username, viewed = group.allViewed, size = 68)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                group.username,
                                color = FlopramPalette.textSecondary,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    HomeAction("New chat", Icons.Filled.Add, Modifier.weight(1f)) { onOpenNewChat() }
                    // 4.4.6 — "AI", not "Assistant": the dock, Explore sheet
                    // and Settings all call it AI; one name everywhere.
                    HomeAction("AI", Icons.Filled.AutoAwesome, Modifier.weight(1f)) { onOpenContext("assistant") }
                    HomeAction("Calls", Icons.Filled.Call, Modifier.weight(1f)) { onOpenContext("calls") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    HomeAction("Saved", Icons.Filled.BookmarkBorder, Modifier.weight(1f)) { onOpenContext("saved") }
                    HomeAction("Channels", Icons.Filled.Campaign, Modifier.weight(1f)) { onTab(MainTab.CHANNELS) }
                    HomeAction("Discover", Icons.Filled.Storefront, Modifier.weight(1f)) { onTab(MainTab.BUSINESSES) }
                }
            }
        }
        if (continueChats.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("CONTINUE", color = FlopramPalette.textSecondary, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
                    continueChats.forEach { chat ->
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                                .background(FlopramPalette.elevatedSurface)
                                .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
                                .clickable { onOpenChat(chat) }
                                .padding(horizontal = 13.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            StatusAvatar(chat.avatar, chat.title, viewed = statusRingViewed(chat.peerId, statusGroups), size = 44)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(chat.title, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                Text(chat.preview, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            if (chat.unreadCount > 0) {
                                Box(
                                    Modifier.size(22.dp).clip(CircleShape).background(FlopramPalette.primary),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(if (chat.unreadCount > 9) "9+" else chat.unreadCount.toString(), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
// 4.4.6 — HomeMetric deleted with Smart Display; it had no other callers.

/**
 * 4.4.5 — one catalogue product card: image, name, price, business name.
 * Kind SERVICE renders a briefcase icon when there is no image (web parity:
 * CatalogView.tsx renders Briefcase for SERVICE, Package otherwise).
 */
@Composable
private fun CatalogueProductCard(product: CatalogueProduct, onClick: () -> Unit) {
    Column(
        Modifier.width(168.dp).clip(FlopramCardShape)
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
            .clickable(onClick = onClick)
    ) {
        if (!product.imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = absoluteMediaUrl(product.imageUrl),
                contentDescription = product.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(96.dp)
                    .clip(RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp))
            )
        } else {
            Box(
                Modifier.fillMaxWidth().height(96.dp).background(FlopramPalette.surface),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    if (product.kind == "SERVICE") Icons.Filled.Work else Icons.Filled.Inventory2,
                    contentDescription = null,
                    tint = FlopramPalette.textTertiary,
                    modifier = Modifier.size(28.dp)
                )
            }
        }
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(product.name, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(product.priceText, color = FlopramPalette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            Text(product.businessName, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/**
 * 4.4.6 — Search Anything: functional global search, opened from the header
 * search icon on every primary screen. Messages come from the existing
 * GET /api/messages/search (ChatExtrasApi.searchGlobal — same endpoint the
 * web GlobalSearch uses, q/dateFrom/dateTo/type/senderId, max 50, newest
 * first); chats and people are filtered locally from the loaded lists.
 * A message result opens its chat (from the loaded list, or a minimal
 * NativeChat built from the server's chatName/chatAvatar when the chat is
 * not in the local list). Plain text search is free; the server gates date /
 * type / sender filters behind Flopram Premium (403) — that error is shown
 * honestly with a "search without filters" retry, never silently dropped.
 */
@Composable
private fun GlobalSearchScreen(
    chats: List<NativeChat>,
    contacts: List<NativeContact>,
    accountId: String,
    account: Account,
    onOpenChat: (NativeChat) -> Unit,
    onStartDirectChat: (String, String, String?) -> Unit,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showProfile by remember { mutableStateOf<NativeContact?>(null) }
    var query by remember { mutableStateOf("") }
    var selectedType by remember { mutableStateOf("") }
    var senderId by remember { mutableStateOf<String?>(null) }
    var dateFrom by remember { mutableStateOf<String?>(null) }
    var dateTo by remember { mutableStateOf<String?>(null) }
    var results by remember { mutableStateOf<List<GlobalSearchResult>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var searched by remember { mutableStateOf(false) }
    var searchSeq by remember { mutableIntStateOf(0) }

    val trimmed = query.trim()
    val hasFilters = selectedType.isNotBlank() || senderId != null || dateFrom != null || dateTo != null
    val canSearch = trimmed.length >= 2 || hasFilters
    val matchingChats = remember(chats, trimmed) {
        if (trimmed.length < 2) emptyList()
        else chats.filter { it.title.contains(trimmed, true) }.take(5)
    }
    val matchingPeople = remember(contacts, trimmed) {
        if (trimmed.length < 2) emptyList()
        else contacts.filter { it.username.contains(trimmed, true) }.take(5)
    }
    val selectedSender = senderId?.let { id -> contacts.firstOrNull { it.id == id } }

    fun runSearch() {
        if (!canSearch) {
            results = emptyList()
            error = null
            searched = false
            loading = false
            return
        }
        val seq = ++searchSeq
        loading = true
        error = null
        scope.launch {
            try {
                val found = ChatExtrasApi.searchGlobal(
                    context, trimmed,
                    type = selectedType.ifBlank { null },
                    senderId = senderId,
                    dateFrom = dateFrom,
                    dateTo = dateTo
                )
                if (seq == searchSeq) {
                    results = found
                    searched = true
                }
            } catch (e: Exception) {
                if (seq == searchSeq) {
                    error = e.message ?: "Search could not be completed."
                    results = emptyList()
                    searched = true
                }
            } finally {
                if (seq == searchSeq) loading = false
            }
        }
    }

    // Debounced: a search fires 400 ms after the last keystroke/filter change.
    LaunchedEffect(trimmed, selectedType, senderId, dateFrom, dateTo) {
        if (!canSearch) {
            results = emptyList()
            error = null
            searched = false
            loading = false
            return@LaunchedEffect
        }
        delay(400)
        runSearch()
    }

    fun pickDate(current: String?, onPicked: (String) -> Unit) {
        val cal = java.util.Calendar.getInstance()
        runCatching { java.time.LocalDate.parse(current) }.getOrNull()?.let {
            cal.set(it.year, it.monthValue - 1, it.dayOfMonth)
        }
        android.app.DatePickerDialog(
            context,
            { _, year, month, day ->
                onPicked(String.format(java.util.Locale.US, "%04d-%02d-%02d", year, month + 1, day))
            },
            cal.get(java.util.Calendar.YEAR),
            cal.get(java.util.Calendar.MONTH),
            cal.get(java.util.Calendar.DAY_OF_MONTH)
        ).show()
    }
    fun displayDate(value: String?): String = value?.let {
        runCatching {
            java.time.LocalDate.parse(it)
                .format(java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy"))
        }.getOrDefault(it)
    } ?: "Any date"

    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onClose, modifier = Modifier.size(40.dp)) {
                Icon(Icons.Filled.ArrowBack, contentDescription = "Back", tint = FlopramPalette.textPrimary)
            }
            Column(Modifier.weight(1f)) {
                Text("Search anything", color = FlopramPalette.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text("Messages, chats and people", color = FlopramPalette.textSecondary, fontSize = 12.sp)
            }
        }
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Search messages across all chats…", color = FlopramPalette.textSecondary) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { query = "" }) {
                        Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = FlopramPalette.textSecondary, modifier = Modifier.size(18.dp))
                    }
                }
            },
            singleLine = true,
            shape = FlopramFieldShape,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { runSearch() }),
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider,
                cursorColor = FlopramPalette.accent
            )
        )
        Spacer(Modifier.height(10.dp))
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(7.dp)
        ) {
            listOf(
                "" to "All", "text" to "Text", "image" to "Photos",
                "video" to "Videos", "audio" to "Voice", "file" to "Files"
            ).forEach { (type, label) ->
                FilterChip(
                    selected = selectedType == type,
                    onClick = { selectedType = type },
                    shape = RoundedCornerShape(20.dp),
                    label = { Text(label, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = FlopramPalette.elevatedSurface,
                        labelColor = FlopramPalette.textSecondary,
                        selectedContainerColor = FlopramPalette.primary,
                        selectedLabelColor = Color.White
                    )
                )
            }
        }
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("From", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            FilterChip(
                selected = senderId == null,
                onClick = { senderId = null },
                shape = RoundedCornerShape(20.dp),
                label = { Text("Anyone", fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(
                    containerColor = FlopramPalette.elevatedSurface,
                    labelColor = FlopramPalette.textSecondary,
                    selectedContainerColor = FlopramPalette.primary,
                    selectedLabelColor = Color.White
                )
            )
            val senderChips = buildList {
                selectedSender?.let { add(it) }
                matchingPeople.filter { it.id != senderId }.forEach { add(it) }
            }.take(6)
            senderChips.forEach { person ->
                FilterChip(
                    selected = senderId == person.id,
                    onClick = { senderId = if (senderId == person.id) null else person.id },
                    shape = RoundedCornerShape(20.dp),
                    label = { Text(person.username, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = FlopramPalette.elevatedSurface,
                        labelColor = FlopramPalette.textSecondary,
                        selectedContainerColor = FlopramPalette.primary,
                        selectedLabelColor = Color.White
                    )
                )
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            listOf("From" to dateFrom, "To" to dateTo).forEach { (label, value) ->
                Box(
                    Modifier.clip(RoundedCornerShape(20.dp))
                        .background(FlopramPalette.elevatedSurface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(20.dp))
                        .clickable {
                            pickDate(value) { picked ->
                                if (label == "From") dateFrom = picked else dateTo = picked
                            }
                        }
                        .padding(horizontal = 12.dp, vertical = 7.dp)
                ) {
                    Text("$label · ${displayDate(value)}", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
            }
            if (hasFilters) {
                TextButton(onClick = {
                    selectedType = ""
                    senderId = null
                    dateFrom = null
                    dateTo = null
                }, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
                    Text("Clear filters", color = FlopramPalette.accent, fontSize = 12.sp)
                }
            }
        }
        Text(
            "Plain text search is free. Date, type and sender filters need Flopram Premium (the server enforces this).",
            color = FlopramPalette.textSecondary, fontSize = 11.sp,
            modifier = Modifier.padding(top = 8.dp)
        )
        if (loading) {
            LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 10.dp), color = FlopramPalette.accent)
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { message ->
            Column(Modifier.fillMaxWidth().padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(message, color = FlopramPalette.danger, fontSize = 13.sp)
                if (message.contains("Premium", ignoreCase = true)) {
                    FlopramSecondaryButton(
                        text = "Search without filters",
                        onClick = {
                            selectedType = ""
                            senderId = null
                            dateFrom = null
                            dateTo = null
                        }
                    )
                } else {
                    FlopramSecondaryButton(text = "Try again", onClick = { runSearch() })
                }
            }
        }
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp),
            contentPadding = PaddingValues(bottom = 18.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (!canSearch && error == null) {
                item {
                    FlopramEmptyState(
                        icon = Icons.Filled.Search,
                        title = "Search all messages",
                        body = "Type at least 2 characters to search every message, or pick a type, sender or date filter."
                    )
                }
            }
            if (matchingPeople.isNotEmpty()) {
                item {
                    Text("PEOPLE", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp, modifier = Modifier.padding(top = 4.dp))
                }
                items(matchingPeople, key = { it.id }) { person ->
                    Row(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(FlopramPalette.elevatedSurface)
                            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
                            .clickable { onStartDirectChat(person.id, person.username, person.avatar) }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(Modifier.clickable { showProfile = person }) { FlopramAvatar(person.avatar, person.username, 40.dp) }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(person.username, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            Text(if (person.online) "Online" else "Tap to message", color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 1)
                        }
                        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                    }
                }
            }
            if (matchingChats.isNotEmpty()) {
                item {
                    Text("CHATS", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp, modifier = Modifier.padding(top = 4.dp))
                }
                items(matchingChats, key = { it.id }) { chat ->
                    Row(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(FlopramPalette.elevatedSurface)
                            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
                            .clickable { onOpenChat(chat) }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramAvatar(chat.avatar, chat.title, 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(chat.title, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            Text(chat.preview, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                    }
                }
            }
            if (searched && error == null && results.isNotEmpty()) {
                item {
                    Text("MESSAGES", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp, modifier = Modifier.padding(top = 4.dp))
                }
                items(results, key = { it.id }) { result ->
                    val snippet = when (result.type) {
                        "image" -> "Photo" + if (result.text.isNotBlank()) " · ${result.text}" else ""
                        "video" -> "Video" + if (result.text.isNotBlank()) " · ${result.text}" else ""
                        "audio" -> "Voice note"
                        "file" -> "Document" + if (result.text.isNotBlank()) " · ${result.text}" else ""
                        "location" -> "Location"
                        "contact" -> "Contact"
                        else -> result.text.ifBlank { "[Attachment]" }
                    }
                    Row(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(FlopramPalette.elevatedSurface)
                            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
                            .clickable {
                                val target = chats.firstOrNull { it.id == result.chatId }
                                    ?: NativeChat(
                                        id = result.chatId,
                                        title = result.chatName,
                                        preview = result.text,
                                        avatar = result.chatAvatar
                                    )
                                onOpenChat(target)
                            }
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramAvatar(result.chatAvatar, result.chatName, 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(result.senderName, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(chatTimestamp(result.createdAt), color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            }
                            Text(snippet, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(result.chatName, color = FlopramPalette.accent, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            if (searched && error == null && results.isEmpty() && matchingChats.isEmpty() && matchingPeople.isEmpty() && !loading) {
                item {
                    FlopramEmptyState(
                        icon = Icons.Filled.Search,
                        title = "No matches",
                        body = "Nothing matched \"$trimmed\". Try different words or clear the filters."
                    )
                }
            }
        }
    }
    showProfile?.let { person ->
        UserProfileSheet(
            contact = person,
            accountId = accountId,
            account = account,
            commonGroups = emptyList(),
            onMessage = { contact -> showProfile = null; onStartDirectChat(contact.id, contact.username, contact.avatar) },
            onDismiss = { showProfile = null }
        )
    }
}

@Composable
private fun HomeAction(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier, onClick: () -> Unit) {
    Column(
        // 4.4.5 — quick-action tiles use the design-system card radius (18dp),
        // not a third tile radius family (was 20dp card / 15dp icon box).
        modifier.clip(FlopramCardShape)
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, FlopramCardShape)
            .clickable(onClick = onClick).padding(vertical = 14.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(FlopramPalette.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = FlopramPalette.primary, modifier = Modifier.size(23.dp))
        }
        Spacer(Modifier.height(8.dp))
        Text(label, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun BusinessDiscoveryScreen(
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onOpenChat: (String, String, String?) -> Unit,
    preselectedUserId: String? = null,
    onPreselectedConsumed: () -> Unit = {}
) {
    var query by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("") }
    var categories by remember { mutableStateOf<List<String>>(emptyList()) }
    var businesses by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var retry by remember { mutableStateOf(0) }
    LaunchedEffect(Unit) {
        runCatching { onSettingsAction("business-categories", JSONObject()) }.onSuccess { result ->
            val arr = result.optJSONArray("categories") ?: JSONArray()
            // 4.4.5 — case-insensitive dedupe (keeps the first casing), so
            // "Fashions" and "fashions" no longer render as two chips. The
            // root cause is server-side (GET /launch/businesses/categories
            // uses case-sensitive Prisma distinct); the server fix ships as
            // a changed-file copy in 4.4.5 (server/src/routes/launch.ts).
            categories = List(arr.length()) { arr.optString(it) }
                .filter { it.isNotBlank() }.distinctBy { it.lowercase() }
        }
    }
    // 4.4.5 — home catalogue tap-through: open this business's sheet.
    LaunchedEffect(preselectedUserId) {
        val id = preselectedUserId ?: return@LaunchedEffect
        onPreselectedConsumed()
        runCatching { onSettingsAction("business-profile", JSONObject().put("userId", id)) }.onSuccess { result ->
            val user = result.optJSONObject("user") ?: JSONObject()
            selected = JSONObject()
                .put("userId", result.optString("userId").ifBlank { id })
                .put("businessName", result.optString("businessName"))
                .put("username", user.optString("username"))
                .put("avatar", user.optString("avatar"))
                .put("category", result.optString("category"))
                .put("description", result.optString("description"))
                .put("location", result.optString("address"))
        }
    }
    LaunchedEffect(query, category, retry) {
        delay(250)
        loading = true
        error = null
        try {
            val result = onSettingsAction("business-search", JSONObject().put("query", query).put("category", category))
            val arr = result.optJSONArray("businesses") ?: JSONArray()
            businesses = List(arr.length()) { arr.optJSONObject(it) ?: JSONObject() }.filter { it.optString("userId").isNotBlank() }
        } catch (e: Exception) { error = e.message ?: "Business discovery could not be loaded."; businesses = emptyList() }
        finally { loading = false }
    }
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // 4.4.6 — no in-screen "Discover businesses" title: the header
            // already shows it.
            Text("Find businesses on Flopram by name or category.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
            OutlinedTextField(value = query, onValueChange = { query = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, shape = FlopramFieldShape, placeholder = { Text("Search businesses") })
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                FilterChip(selected = category.isBlank(), onClick = { category = "" }, label = { Text("All") })
                categories.forEach { item -> FilterChip(selected = category == item, onClick = { category = if (category == item) "" else item }, label = { Text(item) }) }
            }
        }
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = FlopramPalette.danger, modifier = Modifier.padding(16.dp)) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // 4.4.5 — a proper empty state instead of a blank list (and never
            // the red "Provide a search query or category" string, which was
            // from an older build and is in neither client at HEAD).
            if (!loading && error == null && businesses.isEmpty()) {
                item {
                    FlopramEmptyState(
                        icon = Icons.Filled.Storefront,
                        title = "No businesses yet",
                        body = if (query.isBlank() && category.isBlank()) "Try a different search or category to discover businesses on Flopram." else "No businesses match this search. Try a different search or category."
                    )
                }
            }
            items(businesses, key = { it.optString("userId") }) { business ->
                val name = business.optString("businessName").ifBlank { business.optString("username", "Business") }
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(FlopramPalette.surface).clickable { selected = business }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(46.dp).clip(CircleShape).background(FlopramPalette.elevatedSurface), contentAlignment = Alignment.Center) {
                        Text(name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                        val avatar = business.optString("avatar")
                        if (avatar.isNotBlank() && avatar != "null") AsyncImage(model = absoluteMediaUrl(avatar), contentDescription = "Business picture", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(name, color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold)
                        Text(business.optString("category").ifBlank { "Business" }, color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        Text(business.optString("location"), color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1)
                    }
                    Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                }
            }
        }
    }
    selected?.let { business ->
        val name = business.optString("businessName").ifBlank { business.optString("username", "Business") }
        val category = business.optString("category").ifBlank { "Business" }
        FlopramSheet(
            onDismissRequest = { selected = null },
            title = name,
            subtitle = category
        ) {
            Text(
                business.optString("description").ifBlank { "No business description provided." },
                color = FlopramPalette.textSecondary,
                fontSize = 13.sp
            )
            // 4.4.5 — the public profile carries `address`, not `location`.
            val location = business.optString("location").ifBlank { business.optString("address") }
            if (location.isNotBlank()) {
                FlopramActionRow("Location", Icons.Filled.Place, {}, supporting = location, enabled = false)
            }
            // 4.4.5 — catalogue preview for this business
            // (GET /api/catalog/:userId, published items only). A business
            // without a catalogue simply shows no preview rows.
            var sheetCatalogue by remember(business.optString("userId")) { mutableStateOf<List<CatalogueProduct>>(emptyList()) }
            LaunchedEffect(business.optString("userId")) {
                val id = business.optString("userId")
                if (id.isBlank()) return@LaunchedEffect
                runCatching { onSettingsAction("catalog", JSONObject().put("userId", id)) }.onSuccess { result ->
                    sheetCatalogue = parseCatalogue(result, id, name).take(6)
                }
            }
            if (sheetCatalogue.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Text("CATALOGUE", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp)
                sheetCatalogue.forEach { product ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(product.name, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(product.businessName, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Text(product.priceText, color = FlopramPalette.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FlopramPrimaryButton(
                    text = "Message business",
                    icon = Icons.Filled.Chat,
                    onClick = {
                        val id = business.optString("userId")
                        // 4.4.5 — the public profile nests username/avatar
                        // under `user`; fall back through both shapes.
                        val user = business.optJSONObject("user")
                        val username = business.optString("username")
                            .ifBlank { user?.optString("username").orEmpty() }.ifBlank { name }
                        val avatar = business.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                            ?: user?.optString("avatar")?.takeIf { it.isNotBlank() && it != "null" }
                        selected = null
                        onOpenChat(id, username, avatar)
                    },
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}
@Composable
private fun VoiceRecordingWaveform(amplitude: Float, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val bars = 24
        val gap = 2.dp.toPx()
        val barWidth = ((size.width - gap * (bars - 1)) / bars).coerceAtLeast(1f)
        repeat(bars) { index ->
            val rhythm = 0.22f + ((index * 7) % 13) / 16f
            val level = (0.12f + amplitude * rhythm).coerceIn(0.08f, 0.95f)
            val barHeight = (size.height * level).coerceAtLeast(3.dp.toPx())
            val x = index * (barWidth + gap)
            drawRoundRect(
                color = FlopramPalette.accent.copy(alpha = 0.72f + (index % 3) * 0.09f),
                topLeft = Offset(x, (size.height - barHeight) / 2f),
                size = Size(barWidth, barHeight),
                cornerRadius = CornerRadius(barWidth / 2f, barWidth / 2f)
            )
        }
    }
}

@Composable
private fun ChatsScreen(
    chats: List<NativeChat>,
    query: String,
    onQuery: (String) -> Unit,
    filter: String,
    onFilter: (String) -> Unit,
    chatError: String?,
    onRefresh: () -> Unit,
    onOpenChat: (NativeChat) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onStartDirectChat: (String, String, String?) -> Unit,
    onCreateGroupChat: (String, List<String>) -> Unit,
    newChatRequest: Int = 0
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var actionChat by remember { mutableStateOf<NativeChat?>(null) }
    var confirmAction by remember { mutableStateOf<String?>(null) }
    var actionBusy by remember { mutableStateOf(false) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var showNewChat by remember { mutableStateOf(false) }
    var users by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var usersLoading by remember { mutableStateOf(false) }
    var usersError by remember { mutableStateOf<String?>(null) }
    var userQuery by remember { mutableStateOf("") }
    var groupMode by remember { mutableStateOf(false) }
    var groupName by remember { mutableStateOf("") }
    var selectedUsers by remember { mutableStateOf(setOf<String>()) }
    val contactsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) {
            usersError = "Allow contacts access to find people you already know. You can still search Flopram usernames and emails."
        } else {
            scope.launch {
                usersLoading = true
                usersError = null
                try {
                    val phones = readFlopramContactPhoneNumbers(context)
                    val emails = readFlopramContactEmails(context)
                    if (phones.isEmpty() && emails.isEmpty()) throw IllegalStateException("No phone numbers or email addresses were found in your contacts.")
                    val response = onSettingsAction(
                        "sync-contacts",
                        JSONObject().put("phones", JSONArray(phones)).put("emails", JSONArray(emails))
                    )
                    val matches = response.optJSONArray("users") ?: JSONArray()
                    val matchedUsers = List(matches.length()) { matches.optJSONObject(it) ?: JSONObject() }
                        .filter { it.optString("id").isNotBlank() }
                    users = (users + matchedUsers).distinctBy { it.optString("id") }
                    if (matchedUsers.isEmpty()) usersError = "No Flopram accounts matched your saved phone numbers or email addresses yet. Try searching by username or email."
                } catch (e: Exception) {
                    usersError = e.message ?: "Contacts could not be synced."
                } finally {
                    usersLoading = false
                }
            }
        }
    }
    fun openNewChat() {
        showNewChat = true
        usersError = null
        if (users.isEmpty() && !usersLoading) {
            usersLoading = true
            scope.launch {
                try {
                    val result = onSettingsAction("chat-users", JSONObject())
                    val arr = result.optJSONArray("users") ?: JSONArray()
                    users = List(arr.length()) { arr.optJSONObject(it) ?: JSONObject() }
                        .filter { it.optString("id").isNotBlank() }
                } catch (e: Exception) {
                    usersError = e.message ?: "People could not be loaded."
                } finally {
                    usersLoading = false
                }
            }
        }
    }
    fun performAction(action: String, chat: NativeChat) {
        scope.launch {
            actionBusy = true
            actionError = null
            try {
                val key = when (action) {
                    "mute" -> "chat-mute"
                    "archive" -> "chat-archive"
                    "clear" -> "chat-clear"
                    "read" -> "chat-read"
                    else -> "chat-delete"
                }
                onSettingsAction(key, JSONObject().put("chatId", chat.id).put("enabled", when (action) {
                    "mute" -> !chat.isMuted
                    "archive" -> !chat.isArchived
                    else -> false
                }))
                actionChat = null
                confirmAction = null
                onRefresh()
            } catch (e: Exception) {
                actionError = e.message ?: "The chat action could not be completed."
            } finally { actionBusy = false }
        }
    }
    val filters = listOf("All", "Unread", "Groups", "Archived", "Contacts")
    val chatListState = rememberLazyListState()
    val collapseSearchHeader by remember { derivedStateOf { chatListState.firstVisibleItemIndex > 0 || chatListState.firstVisibleItemScrollOffset > 96 } }
    LaunchedEffect(newChatRequest) {
        if (newChatRequest > 0) openNewChat()
    }
    Column(Modifier.fillMaxSize()) {
        if (!collapseSearchHeader) {
        Row(Modifier.padding(horizontal = 22.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query, onValueChange = onQuery, modifier = Modifier.weight(1f),
                // 4.4.6 — this field filters the chat list only. Global
                // message search lives in the header (Search Anything).
                placeholder = { Text("Search chats…", color = FlopramPalette.textSecondary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                singleLine = true, shape = FlopramFieldShape,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                    focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider,
                    cursorColor = FlopramPalette.accent
                )
            )
            FlopramRoundButton(
                icon = Icons.Filled.Edit,
                contentDescription = "New chat",
                onClick = { openNewChat() },
                size = 42.dp
            )
        }
        }
        val filterScroll = rememberScrollState()
        Box(Modifier.fillMaxWidth()) {
            Row(
                Modifier.fillMaxWidth().horizontalScroll(filterScroll).padding(horizontal = 18.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                filters.forEach { label ->
                    FilterChip(
                        selected = filter == label,
                        onClick = { onFilter(label) },
                        shape = RoundedCornerShape(20.dp),
                        label = { Text(label, fontSize = 13.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = FlopramPalette.elevatedSurface,
                            labelColor = FlopramPalette.textSecondary,
                            selectedContainerColor = FlopramPalette.primary,
                            selectedLabelColor = Color.White
                        )
                    )
                }
            }
            if (filterScroll.canScrollForward) {
                Box(
                    Modifier.align(Alignment.CenterEnd).width(36.dp).height(44.dp)
                        .background(Brush.horizontalGradient(listOf(Color.Transparent, FlopramPalette.background)))
                )
            }
        }
        chatError?.takeUnless { message ->
            message.contains("Unable to resolve host", ignoreCase = true) ||
                message.contains("No address associated with hostname", ignoreCase = true) ||
                message.contains("UnknownHostException", ignoreCase = true) ||
                message.contains("Failed to connect to", ignoreCase = true)
        }?.let {
            Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp))
        }
        val activeChats = chats.filter { it.unreadCount > 0 && !it.isMuted }
        val settledChats = chats.filterNot { it.unreadCount > 0 && !it.isMuted }
        if (chats.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(42.dp))
                    Spacer(Modifier.height(12.dp))
                    Text("No conversations yet", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                    Text(
                        when (filter) {
                            "Archived" -> "Archived conversations will appear here."
                            "Unread" -> "You are all caught up."
                            else -> "Find someone on Flopram or start a new conversation."
                        },
                        color = FlopramPalette.textSecondary,
                        fontSize = 13.sp
                    )
                    if (filter != "Archived" && filter != "Unread") {
                        Spacer(Modifier.height(14.dp))
                        FlopramPrimaryButton(
                            text = "Find people · New chat",
                            onClick = { openNewChat() },
                            modifier = Modifier.padding(horizontal = 24.dp)
                        )
                    }
                }
            }
        } else {
            LazyColumn(state = chatListState, contentPadding = PaddingValues(start = 18.dp, end = 18.dp, bottom = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (activeChats.isNotEmpty()) {
                    item { FlopramSectionLabel("Active now", Modifier.padding(horizontal = 6.dp, vertical = 4.dp)) }
                    items(activeChats, key = { it.id }) { chat ->
                        ChatListRow(chat, onClick = { onOpenChat(chat) }, onLongClick = { actionChat = chat; actionError = null })
                    }
                }
                if (settledChats.isNotEmpty()) {
                    item { FlopramSectionLabel(if (activeChats.isEmpty()) "Recent" else "Earlier", Modifier.padding(horizontal = 6.dp, vertical = 4.dp)) }
                    items(settledChats, key = { it.id }) { chat ->
                        ChatListRow(chat, onClick = { onOpenChat(chat) }, onLongClick = { actionChat = chat; actionError = null })
                    }
                }
            }
        }
    }
    actionChat?.let { target ->
        FlopramSheet(onDismissRequest = { if (!actionBusy) actionChat = null }) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)) {
                FlopramAvatar(target.avatar, target.title, 44.dp)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(target.title, color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Text(if (target.isGroup) "Group conversation" else "Conversation", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
            }
            FlopramActionRow("Open chat", Icons.Filled.ChatBubbleOutline, enabled = !actionBusy, onClick = { actionChat = null; onOpenChat(target) })
            if (target.unreadCount > 0) {
                FlopramActionRow("Mark as read", Icons.Filled.DoneAll, enabled = !actionBusy, onClick = { performAction("read", target) })
            }
            FlopramActionRow(
                if (target.isMuted) "Unmute notifications" else "Mute notifications",
                if (target.isMuted) Icons.Filled.NotificationsActive else Icons.Filled.NotificationsOff,
                enabled = !actionBusy,
                onClick = { performAction("mute", target) }
            )
            FlopramActionRow(
                if (target.isArchived) "Unarchive chat" else "Archive chat",
                Icons.Filled.Archive,
                enabled = !actionBusy,
                onClick = { performAction("archive", target) }
            )
            FlopramActionRow("Clear chat history", Icons.Filled.CleaningServices, enabled = !actionBusy, onClick = { confirmAction = "clear" })
            FlopramActionRow("Delete chat", Icons.Filled.Delete, destructive = true, enabled = !actionBusy, onClick = { confirmAction = "delete" })
            actionError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp, modifier = Modifier.padding(start = 4.dp)) }
            if (actionBusy) LinearProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 4.dp), color = FlopramPalette.accent)
        }
        confirmAction?.let { action ->
            FlopramDialog(
                title = if (action == "clear") "Clear chat history?" else "Delete chat?",
                message = if (action == "clear") "This deletes every message in this chat for everyone and cannot be undone." else "This removes this conversation from your chat list.",
                onDismissRequest = { if (!actionBusy) confirmAction = null },
                confirmLabel = if (actionBusy) "Working…" else if (action == "clear") "Clear" else "Delete",
                onConfirm = { performAction(action, target) },
                destructive = true,
                confirmEnabled = !actionBusy
            )
        }
    }
    if (showNewChat) {
        val normalized = userQuery.trim()
        val visibleUsers = users.filter {
            normalized.isBlank() || it.optString("username").contains(normalized, true) || it.optString("email").contains(normalized, true)
        }
        FlopramSheet(onDismissRequest = {
            if (!usersLoading) {
                showNewChat = false
                userQuery = ""
                selectedUsers = emptySet()
                groupMode = false
                groupName = ""
            }
        }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (groupMode) "New group" else "New chat",
                    color = FlopramPalette.textPrimary,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                TextButton(onClick = {
                    groupMode = !groupMode
                    selectedUsers = emptySet()
                    groupName = ""
                }) {
                    Text(if (groupMode) "Direct" else "Group", color = FlopramPalette.primary, fontWeight = FontWeight.SemiBold)
                }
            }
            if (groupMode) {
                OutlinedTextField(
                    value = groupName,
                    onValueChange = { groupName = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("Group name", color = FlopramPalette.textSecondary) },
                    shape = RoundedCornerShape(14.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = FlopramPalette.textPrimary,
                        unfocusedTextColor = FlopramPalette.textPrimary,
                        focusedBorderColor = FlopramPalette.primary,
                        unfocusedBorderColor = FlopramPalette.divider
                    )
                )
                Text(
                    selectedUsers.size.toString() + " selected",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(start = 4.dp, top = 2.dp)
                )
            }
            OutlinedTextField(
                value = userQuery,
                onValueChange = { userQuery = it },
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                singleLine = true,
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                placeholder = { Text("Search people", color = FlopramPalette.textSecondary) },
                shape = FlopramFieldShape,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = FlopramPalette.textPrimary,
                    unfocusedTextColor = FlopramPalette.textPrimary,
                    focusedBorderColor = FlopramPalette.primary,
                    unfocusedBorderColor = FlopramPalette.divider
                )
            )
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { contactsPermission.launch(Manifest.permission.READ_CONTACTS) }, enabled = !usersLoading) {
                    Icon(Icons.Filled.Sync, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Sync contacts")
                }
                Text("Optional · permission required", color = FlopramPalette.textSecondary, fontSize = 10.sp)
            }
            Text(
                "Phone numbers and email addresses are used only to match Flopram accounts; your address book is not saved to your profile.",
                color = FlopramPalette.textSecondary,
                fontSize = 10.sp
            )
            if (usersLoading) {
                LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 8.dp), color = FlopramPalette.accent)
            }
            usersError?.let {
                Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(8.dp))
                TextButton(onClick = { users = emptyList(); openNewChat() }) { Text("Try again") }
            }
            Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState())) {
                visibleUsers.forEach { user ->
                    val id = user.optString("id")
                    val username = user.optString("username").ifBlank { "Flopram user" }
                    val avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                    val checked = id in selectedUsers
                    Row(
                        Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable {
                                if (groupMode) {
                                    selectedUsers = if (checked) selectedUsers - id else selectedUsers + id
                                } else {
                                    showNewChat = false
                                    onStartDirectChat(id, username, avatar)
                                }
                            }
                            .padding(horizontal = 6.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramAvatar(avatar, username, 38.dp, online = user.optBoolean("online", false))
                        Spacer(Modifier.width(10.dp))
                        Text(
                            username,
                            color = FlopramPalette.textPrimary,
                            fontSize = 14.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        if (groupMode) {
                            Checkbox(
                                checked = checked,
                                onCheckedChange = { on ->
                                    selectedUsers = if (on) selectedUsers + id else selectedUsers - id
                                },
                                colors = CheckboxDefaults.colors(
                                    checkedColor = FlopramPalette.primary,
                                    uncheckedColor = FlopramPalette.textSecondary
                                )
                            )
                        }
                    }
                }
                if (!usersLoading && visibleUsers.isEmpty() && usersError == null) {
                    Text(
                        "No people found.",
                        color = FlopramPalette.textSecondary,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
            if (groupMode) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    FlopramPrimaryButton(
                        text = "Create group",
                        onClick = {
                            showNewChat = false
                            onCreateGroupChat(groupName.trim(), selectedUsers.toList())
                            groupName = ""
                            selectedUsers = emptySet()
                            groupMode = false
                        },
                        enabled = groupName.trim().isNotBlank() && selectedUsers.isNotEmpty()
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatListRow(chat: NativeChat, onClick: () -> Unit, onLongClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(20.dp))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(contentAlignment = Alignment.BottomEnd) {
            FlopramAvatar(chat.avatar, chat.title, 48.dp)
            if (chat.isGroup) {
                Box(
                    Modifier.size(18.dp).clip(CircleShape).background(FlopramPalette.primary)
                        .border(2.dp, FlopramPalette.elevatedSurface, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Filled.Groups, contentDescription = "Group", tint = Color.White, modifier = Modifier.size(10.dp))
                }
            }
        }
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (chat.pinnedMessageId != null) {
                    Icon(Icons.Filled.PushPin, contentDescription = "Pinned", tint = FlopramPalette.textSecondary, modifier = Modifier.size(12.dp))
                    Spacer(Modifier.width(4.dp))
                }
                Text(
                    chat.title,
                    color = FlopramPalette.textPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    chatTimestamp(chat.updatedAt),
                    color = if (chat.unreadCount > 0) FlopramPalette.primary else FlopramPalette.textSecondary,
                    fontSize = 11.sp,
                    fontWeight = if (chat.unreadCount > 0) FontWeight.SemiBold else FontWeight.Normal
                )
            }
            Spacer(Modifier.height(3.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (chat.isMuted) {
                    Icon(Icons.Filled.NotificationsOff, contentDescription = "Muted", tint = FlopramPalette.textSecondary, modifier = Modifier.size(13.dp))
                    Spacer(Modifier.width(4.dp))
                }
                Text(
                    chat.preview.ifBlank { "No messages yet" },
                    color = if (chat.unreadCount > 0) FlopramPalette.textPrimary else FlopramPalette.textSecondary,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                if (chat.unreadCount > 0) {
                    Spacer(Modifier.width(8.dp))
                    Box(
                        Modifier.size(20.dp).clip(CircleShape).background(FlopramPalette.primary),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(if (chat.unreadCount > 9) "9+" else chat.unreadCount.toString(), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun SavedMessagesScreen(
    chats: List<NativeChat>,
    onOpenChat: (NativeChat) -> Unit,
    onAction: suspend (String, JSONObject) -> JSONObject
) {
    var items by remember { mutableStateOf<List<NativeMessage>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var reloadToken by remember { mutableIntStateOf(0) }
    LaunchedEffect(reloadToken) {
        loading = true
        error = null
        try {
            val result = onAction("saved-messages", JSONObject())
            items = parseMessages(result.optJSONArray("messages") ?: JSONArray())
        } catch (e: Exception) {
            error = e.message ?: "Starred messages could not be loaded."
        } finally {
            loading = false
        }
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp)) {
        // 4.4.6 — no in-screen "Saved messages" title: the header already
        // shows "Saved".
        Text("Messages you starred, across every conversation.", color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp, bottom = 10.dp))
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let {
            Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(vertical = 8.dp))
            TextButton(onClick = { reloadToken++ }) { Text("Try again", color = FlopramPalette.primary) }
        }
        if (!loading && error == null && items.isEmpty()) {
            FlopramEmptyState(
                icon = Icons.Filled.StarBorder,
                title = "Nothing saved yet",
                body = "Star any message from a conversation and it will appear here."
            )
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(items, key = { it.id }) { message ->
                val source = chats.firstOrNull { it.id == message.chatId }
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(FlopramPalette.elevatedSurface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
                        .clickable(enabled = source != null) { source?.let(onOpenChat) }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FlopramAvatar(source?.avatar, message.sender, 38.dp)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(message.sender, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                            Text(message.time, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                        }
                        Text(
                            when (message.type) {
                                "image" -> "Photo" + if (message.text.isNotBlank() && message.text != "[Attachment]") " · ${message.text}" else ""
                                "video" -> "Video" + if (message.text.isNotBlank() && message.text != "[Attachment]") " · ${message.text}" else ""
                                "audio" -> "Voice note"
                                "file" -> message.fileName ?: "Document"
                                else -> message.text
                            },
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (source != null) {
                            Text(source.title, color = FlopramPalette.accent, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                    Icon(Icons.Filled.Star, contentDescription = null, tint = Color(0xFFFFD166), modifier = Modifier.size(16.dp))
                }
            }
        }
    }
}


private val StatusColors = listOf(
    "#16A34A", "#0EA5E9", "#6366F1", "#DB2777", "#F59E0B", "#0F172A"
)

private fun statusBackgroundColor(value: String): Color =
    runCatching { Color(android.graphics.Color.parseColor(value)) }
        .getOrDefault(Color(0xFF16A34A))

private fun statusAge(createdAt: String): String {
    if (createdAt.isBlank()) return ""
    return runCatching {
        val created = java.time.Instant.parse(createdAt)
        val minutes = java.time.Duration.between(created, java.time.Instant.now()).toMinutes()
        when {
            minutes < 1 -> "now"
            minutes < 60 -> "${minutes}m ago"
            minutes < 1440 -> "${minutes / 60}h ago"
            else -> "${minutes / 1440}d ago"
        }
    }.getOrDefault("")
}

@Composable
private fun StatusAvatar(
    avatar: String?,
    name: String,
    viewed: Boolean,
    size: Int,
    modifier: Modifier = Modifier
) {
    val ringColor = if (viewed) FlopramPalette.divider else FlopramPalette.accent
    Box(
        modifier.size(size.dp).clip(CircleShape).border(2.dp, ringColor, CircleShape).padding(3.dp),
        contentAlignment = Alignment.Center
    ) {
        // Keep a branded fallback underneath the image so failed or slow
        // avatar requests never leave an empty circle.
        Box(
            Modifier.fillMaxSize().clip(CircleShape)
                .background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))),
            contentAlignment = Alignment.Center
        ) {
            Text(name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
        }
        if (!avatar.isNullOrBlank()) {
            AsyncImage(
                model = absoluteMediaUrl(avatar),
                contentDescription = "${name} profile picture",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clip(CircleShape)
            )
        }
    }
}

@Composable
private fun UpdatesScreen(
    account: Account,
    groups: List<NativeStatusGroup>,
    groupFeeds: List<NativeStatusGroup>,
    loading: Boolean,
    groupLoading: Boolean,
    error: String?,
    groupError: String?,
    onRefresh: () -> Unit,
    onRefreshGroups: () -> Unit,
    onCreateStatus: (String, String, List<Uri>, StatusAudience) -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit,
    onViewGroupStatus: (String) -> Unit,
    onLikeGroupStatus: (String) -> Unit,
    groupLikeBusyIds: Set<String> = emptySet(),
    onMuteStatusUser: (String) -> Unit,
    onUnmuteStatusUser: (String) -> Unit,
    contacts: List<NativeContact>,
    initialSection: String = "recent",
    myChannels: List<NativeChannel>,
    discoverChannels: List<NativeChannel>,
    channelsLoading: Boolean,
    channelsError: String?,
    onRefreshChannels: () -> Unit,
    onOpenChannel: (NativeChannel) -> Unit,
    onToggleChannelFollow: (NativeChannel) -> Unit,
    onSaveChannel: suspend (String?, String, String, Uri?) -> Unit
) {
    val mine = groups.firstOrNull { it.isMine }
    val others = groups.filterNot { it.isMine || it.muted }
    val mutedOthers = groups.filter { !it.isMine && it.muted }
    var muteTarget by remember { mutableStateOf<NativeStatusGroup?>(null) }
    var section by remember(initialSection) { mutableStateOf(initialSection) }
    var showComposer by remember { mutableStateOf(false) }
    var channelCreateRequest by remember { mutableIntStateOf(0) }
    var viewerUserId by remember { mutableStateOf<String?>(null) }
    var viewerGroupChatId by remember { mutableStateOf<String?>(null) }
    var viewerIndex by remember { mutableStateOf(0) }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                // 4.4.6 — no in-screen "Updates" title: the header already
                // shows it. The subtitle stays (it describes the section).
                Text(
                    when (section) {
                        "groups" -> "Status posted inside your groups"
                        "channels" -> "Follow creators and public updates"
                        else -> "Status from your contacts, gone in 24 hours"
                    },
                    color = FlopramPalette.textSecondary,
                    fontSize = 13.sp
                )
            }
            IconButton(onClick = {
                if (section == "channels") channelCreateRequest++ else showComposer = true
            }) {
                Icon(
                    Icons.Filled.Add,
                    contentDescription = if (section == "channels") "Create channel" else "Add status",
                    tint = FlopramPalette.textPrimary
                )
            }
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("recent" to "Recent", "groups" to "Groups", "channels" to "Channels").forEach { (key, label) ->
                val selected = section == key
                Box(
                    Modifier.clip(FlopramPillShape)
                        .background(if (selected) FlopramPalette.textPrimary else FlopramPalette.surface)
                        .clickable { section = key }
                        .padding(horizontal = 15.dp, vertical = 7.dp)
                ) {
                    Text(
                        label,
                        color = if (selected) FlopramPalette.background else FlopramPalette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
        if ((section == "recent" && loading) ||
            (section == "groups" && groupLoading) ||
            (section == "channels" && channelsLoading)
        ) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().padding(start = 22.dp, end = 22.dp, top = 6.dp),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
        }
        val activeError = when (section) {
            "groups" -> groupError
            "channels" -> channelsError
            else -> error
        }
        activeError?.let {
            Text(
                it,
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 6.dp)
            )
        }
        if (section == "channels") {
            ChannelsScreen(
                myChannels = myChannels,
                discoverChannels = discoverChannels,
                loading = channelsLoading,
                error = channelsError,
                onRefresh = onRefreshChannels,
                onOpenChannel = onOpenChannel,
                onToggleFollow = onToggleChannelFollow,
                onSaveChannel = onSaveChannel,
                embedded = true,
                createRequest = channelCreateRequest,
                modifier = Modifier.weight(1f)
            )
        } else {
        LazyColumn(
            Modifier.weight(1f),
            contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (section == "recent") {
            item {
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                        .background(FlopramPalette.surface)
                        .clickable { showComposer = true }
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        StatusAvatar(
                            avatar = account.avatar,
                            name = account.username,
                            viewed = mine == null || mine.allViewed,
                            size = 58
                        )
                        Box(
                            Modifier.align(Alignment.BottomEnd).size(22.dp).clip(CircleShape)
                                .background(FlopramPalette.primary)
                                .border(2.dp, FlopramPalette.surface, CircleShape),
                            contentAlignment = Alignment.Center
                        ) { Icon(Icons.Filled.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp)) }
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text("My status", color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            if (mine == null) "Share a photo or a note" else "${mine.statuses.size} active · tap to add another",
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                    if (mine != null) {
                        TextButton(onClick = { viewerIndex = 0; viewerUserId = mine.userId }) {
                            Text("View", color = FlopramPalette.accent)
                        }
                    } else {
                        TextButton(onClick = { showComposer = true }) {
                            Text("Add", color = FlopramPalette.accent)
                        }
                    }
                }
            }
            item {
                Text(
                    "RECENT UPDATES",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 2.sp,
                    modifier = Modifier.padding(start = 6.dp, top = 8.dp, bottom = 2.dp)
                )
            }
            if (others.isEmpty()) {
                item {
                    Column(
                        Modifier.fillMaxWidth().padding(vertical = 42.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            Icons.Filled.Circle,
                            contentDescription = null,
                            tint = FlopramPalette.textSecondary,
                            modifier = Modifier.size(38.dp)
                        )
                        Spacer(Modifier.height(12.dp))
                        Text("No recent updates", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                        Text(
                            "Status updates from your contacts will appear here.",
                            color = FlopramPalette.textSecondary,
                            fontSize = 13.sp
                        )
                    }
                }
            } else {
                items(others, key = { it.userId }) { group ->
                    val latest = group.statuses.firstOrNull()
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                            .background(FlopramPalette.surface)
                            .clickable { viewerIndex = 0; viewerUserId = group.userId }
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        StatusAvatar(
                            avatar = group.avatar,
                            name = group.username,
                            viewed = group.allViewed,
                            size = 58
                        )
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(group.username, color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${group.statuses.size} update" + (if (group.statuses.size == 1) "" else "s") +
                                    (latest?.let { " · " + statusAge(it.createdAt) } ?: ""),
                                color = FlopramPalette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                        if (!group.allViewed) {
                            Box(Modifier.size(9.dp).clip(CircleShape).background(FlopramPalette.accent))
                            Spacer(Modifier.width(8.dp))
                        }
                        IconButton(onClick = { muteTarget = group }) {
                            Icon(Icons.Filled.VolumeOff, contentDescription = "Mute ${group.username}'s updates", tint = FlopramPalette.textSecondary)
                        }
                        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                    }
                }
            }
            item {
                MutedStatusSection(
                    mutedGroups = mutedOthers,
                    onOpen = { viewerIndex = 0; viewerUserId = it },
                    onUnmute = onUnmuteStatusUser
                )
            }
            } else {
                if (groupFeeds.isEmpty() && !groupLoading) {
                    item {
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 42.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Icon(
                                Icons.Filled.Groups,
                                contentDescription = null,
                                tint = FlopramPalette.textSecondary,
                                modifier = Modifier.size(40.dp)
                            )
                            Spacer(Modifier.height(12.dp))
                            Text("No group updates", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                            Text(
                                "Status posted inside your groups will appear here.",
                                color = FlopramPalette.textSecondary,
                                fontSize = 13.sp
                            )
                        }
                    }
                } else {
                    item {
                        Text(
                            "GROUP UPDATES",
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 2.sp,
                            modifier = Modifier.padding(start = 6.dp, top = 8.dp, bottom = 2.dp)
                        )
                    }
                    items(groupFeeds, key = { it.groupChatId ?: it.userId }) { feed ->
                        val latest = feed.statuses.firstOrNull()
                        val title = feed.title?.takeIf { it.isNotBlank() } ?: "Group"
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                                .background(FlopramPalette.surface)
                                .clickable {
                                    viewerUserId = null
                                    viewerIndex = 0
                                    viewerGroupChatId = feed.groupChatId
                                }
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                Modifier.size(58.dp).clip(RoundedCornerShape(18.dp))
                                    .background(FlopramPalette.violet.copy(alpha = 0.2f))
                                    .border(
                                        1.dp,
                                        FlopramPalette.violet.copy(alpha = 0.42f),
                                        RoundedCornerShape(18.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    title.take(1).uppercase(),
                                    color = FlopramPalette.violet,
                                    fontSize = 23.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Spacer(Modifier.width(14.dp))
                            Column(Modifier.weight(1f)) {
                                Text(
                                    title,
                                    color = FlopramPalette.textPrimary,
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    "${feed.statuses.size} update" + (if (feed.statuses.size == 1) "" else "s") +
                                        " · " + (latest?.authorName?.takeIf { it.isNotBlank() } ?: "Group member") +
                                        (latest?.let { " · " + statusAge(it.createdAt) } ?: ""),
                                    color = FlopramPalette.textSecondary,
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Box(Modifier.size(9.dp).clip(CircleShape).background(FlopramPalette.violet))
                            Spacer(Modifier.width(8.dp))
                            Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                        }
                    }
                }
            }
        }
        }
    }

    if (showComposer) {
        StatusComposerDialog(
            onDismiss = { showComposer = false },
            onCreate = { text, background, mediaUris, audience ->
                onCreateStatus(text, background, mediaUris, audience)
                showComposer = false
            },
            contacts = contacts
        )
    }

    muteTarget?.let { target ->
        StatusMuteDialog(
            username = target.username,
            isMuted = target.muted,
            busy = false,
            error = null,
            onDismiss = { muteTarget = null },
            onConfirm = {
                muteTarget = null
                if (target.muted) onUnmuteStatusUser(target.userId) else onMuteStatusUser(target.userId)
            }
        )
    }

    val activeViewer = viewerGroupChatId?.let { id ->
        groupFeeds.firstOrNull { it.groupChatId == id }
    } ?: viewerUserId?.let { id ->
        groups.firstOrNull { it.userId == id }
    }
    if (activeViewer != null) {
        StatusViewerDialog(
            group = activeViewer,
            startIndex = viewerIndex,
            currentUserId = account.id,
            onClose = {
                viewerUserId = null
                viewerGroupChatId = null
            },
            onViewStatus = onViewStatus,
            onLikeStatus = onLikeStatus,
            onDeleteStatus = { statusId ->
                onDeleteStatus(statusId)
                viewerUserId = null
                viewerGroupChatId = null
            },
            onDeleteGroupStatus = { statusId ->
                onDeleteGroupStatus(statusId)
                viewerUserId = null
                viewerGroupChatId = null
            },
            onReplyToStatus = onReplyToStatus,
            onViewGroupStatus = onViewGroupStatus,
            onLikeGroupStatus = onLikeGroupStatus,
            groupLikeBusyIds = groupLikeBusyIds,
            siblingGroups = if (viewerGroupChatId != null) groupFeeds else groups,
            onSwipeToGroup = { adjacent ->
                viewerIndex = 0
                if (adjacent.groupChatId != null) {
                    viewerUserId = null
                    viewerGroupChatId = adjacent.groupChatId
                } else {
                    viewerGroupChatId = null
                    viewerUserId = adjacent.userId
                }
            }
        )
    }
}

@Composable
private fun StatusComposerDialog(
    onDismiss: () -> Unit,
    onCreate: (String, String, List<Uri>, StatusAudience) -> Unit,
    contacts: List<NativeContact> = emptyList()
) {
    var text by remember { mutableStateOf("") }
    var background by remember { mutableStateOf(StatusColors.first()) }
    var media by remember { mutableStateOf<Uri?>(null) }
    var extraFiles by remember { mutableStateOf(listOf<Uri>()) }
    var audience by remember { mutableStateOf(StatusAudience()) }
    var showAudience by remember { mutableStateOf(false) }
    var editingMedia by remember { mutableStateOf<Uri?>(null) }
    var editingVideo by remember { mutableStateOf<Uri?>(null) }
    val context = LocalContext.current
    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { picked ->
        if (picked != null) {
            val mime = context.contentResolver.getType(picked)
            when {
                mime?.startsWith("image/") == true -> editingMedia = picked
                mime?.startsWith("video/") == true -> editingVideo = picked
                else -> media = picked
            }
        }
    }
    val canShare = text.isNotBlank() || media != null || extraFiles.isNotEmpty()

    FlopramDialog(
        title = "New status",
        onDismissRequest = onDismiss,
        confirmLabel = "Share",
        onConfirm = { onCreate(text.trim(), background, listOfNotNull(media) + extraFiles, audience) },
        confirmEnabled = canShare,
        dismissLabel = "Cancel",
        modifier = Modifier.fillMaxWidth(0.94f)
    ) {
        Column(
            Modifier.heightIn(max = 520.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedTextField(
                value = text,
                onValueChange = { if (it.length <= 700) text = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("What is on your mind?", color = FlopramPalette.textSecondary) },
                minLines = 3,
                maxLines = 6,
                shape = FlopramFieldShape
            )
            Text("Background", color = FlopramPalette.textSecondary, fontSize = 12.sp)
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StatusColors.forEach { hex ->
                    Box(
                        Modifier.size(34.dp).clip(CircleShape)
                            .background(statusBackgroundColor(hex))
                            .border(
                                if (background == hex) 2.dp else 1.dp,
                                if (background == hex) Color.White else FlopramPalette.divider,
                                CircleShape
                            )
                            .clickable { background = hex }
                    )
                }
            }
            OutlinedButton(
                onClick = { mediaPicker.launch(arrayOf("image/*", "video/*")) },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(Icons.Filled.Image, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(if (media == null) "Add a photo or video" else "Media selected")
            }
            if (media != null) {
                TextButton(onClick = { media = null }) { Text("Remove attachment") }
            }
            StatusMultiFilePicker(onFilesSelected = { extraFiles = it })
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                    .background(FlopramPalette.surface)
                    .clickable { showAudience = true }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Filled.Public, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text("Who can see this", color = FlopramPalette.textPrimary, fontSize = 14.sp)
                    Text(audience.summary(), color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
                Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
            }
            Text(
                "Photos are edited before upload. Statuses are visible to people on Flopram and disappear after 24 hours.",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp
            )
        }
    }
    if (showAudience) {
        StatusAudiencePicker(
            contacts = contacts,
            initial = audience,
            onDismiss = { showAudience = false },
            onConfirm = { audience = it; showAudience = false }
        )
    }
    editingMedia?.let { uri ->
        ImageEditorDialog(
            sourceUri = uri,
            onCancel = { editingMedia = null },
            onDone = { edited ->
                editingMedia = null
                media = edited
            }
        )
    }
    editingVideo?.let { uri ->
        VideoEditorDialog(
            sourceUri = uri,
            onCancel = { editingVideo = null },
            onDone = { edited ->
                editingVideo = null
                media = edited
            }
        )
    }
}

@Composable
private fun StatusViewerDialog(
    group: NativeStatusGroup,
    startIndex: Int,
    currentUserId: String,
    onClose: () -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit,
    onViewGroupStatus: ((String) -> Unit)? = null,
    onLikeGroupStatus: ((String) -> Unit)? = null,
    groupLikeBusyIds: Set<String> = emptySet(),
    siblingGroups: List<NativeStatusGroup> = emptyList(),
    onSwipeToGroup: ((NativeStatusGroup) -> Unit)? = null
) {
    if (group.statuses.isEmpty()) return
    val isGroupFeed = group.groupChatId != null
    var index by remember(group.groupChatId, group.userId) {
        mutableStateOf(startIndex.coerceIn(0, group.statuses.lastIndex))
    }
    var confirmDelete by remember { mutableStateOf(false) }
    var replyText by remember(group.groupChatId, group.userId) { mutableStateOf("") }
    var showViewers by remember { mutableStateOf(false) }
    var viewers by remember { mutableStateOf(listOf<NativeStatusViewer>()) }
    var loadingViewers by remember { mutableStateOf(false) }
    var showLikers by remember { mutableStateOf(false) }
    var likers by remember { mutableStateOf(listOf<NativeStatusLiker>()) }
    var loadingLikers by remember { mutableStateOf(false) }
    val safeIndex = index.coerceIn(0, group.statuses.lastIndex)
    val status = group.statuses[safeIndex]
    val authorId = status.authorId.takeIf { it.isNotBlank() } ?: group.userId
    val authorName = status.authorName.takeIf { it.isNotBlank() } ?: group.username
    val authorAvatar = if (isGroupFeed) status.authorAvatar else group.avatar
    val isOwnStatus = (isGroupFeed && status.authorId.isNotBlank() && status.authorId == currentUserId) ||
        (!isGroupFeed && group.isMine)
    val paused = confirmDelete || showViewers || showLikers || replyText.isNotBlank()
    val context = LocalContext.current
    val shareScope = rememberCoroutineScope()
    var sharingStatus by remember(status.id) { mutableStateOf(false) }
    val shareStatus: () -> Unit = {
        if (!sharingStatus) {
            sharingStatus = true
            shareScope.launch {
                try {
                    val mediaUrl = status.mediaUrl
                    val shareIntent = if (!mediaUrl.isNullOrBlank()) {
                        val (uri, mime) = withContext(Dispatchers.IO) {
                            val isVideo = status.mediaType.equals("video", true)
                            val mimeType = if (isVideo) "video/mp4" else "image/jpeg"
                            val extension = if (isVideo) "mp4" else "jpg"
                            val file = File(context.cacheDir, "flopram-status-${status.id}.$extension")
                            URL(absoluteMediaUrl(mediaUrl)).openConnection().apply {
                                connectTimeout = 12_000
                                readTimeout = 20_000
                            }.getInputStream().use { input -> file.outputStream().use { output -> input.copyTo(output) } }
                            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file) to mimeType
                        }
                        Intent(Intent.ACTION_SEND).apply {
                            type = mime
                            putExtra(Intent.EXTRA_STREAM, uri)
                            if (status.text.isNotBlank()) putExtra(Intent.EXTRA_TEXT, status.text)
                            clipData = ClipData.newUri(context.contentResolver, "Flopram status media", uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    } else {
                        Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, status.text.ifBlank { "Shared from Flopram" })
                        }
                    }
                    context.startActivity(Intent.createChooser(shareIntent, "Share status"))
                } catch (e: Exception) {
                    Toast.makeText(context, e.message ?: "Status media could not be shared.", Toast.LENGTH_LONG).show()
                } finally {
                    sharingStatus = false
                }
            }
        }
    }
    val sendReply: () -> Unit = {
        val text = replyText.trim()
        if (text.isNotEmpty()) {
            onReplyToStatus(authorId, status.id, text)
            replyText = ""
            // Keep the viewer open; the sent chat message carries a quoted
            // status snapshot and can be inspected later in the conversation.
        }
    }

    LaunchedEffect(group.groupChatId, group.userId, safeIndex) {
        // 4.4.6 — group statuses DO have a view endpoint now (Phase 5
        // backend + StatusPhase4Api); the old comment was stale.
        if (isGroupFeed) onViewGroupStatus?.invoke(status.id) else onViewStatus(status.id)
    }

    LaunchedEffect(showViewers, status.id) {
        if (!showViewers || !isOwnStatus || isGroupFeed) return@LaunchedEffect
        loadingViewers = true
        viewers = runCatching { StatusExtrasApi.viewers(context, status.id) }.getOrElse { emptyList() }
        loadingViewers = false
    }

    LaunchedEffect(showLikers, status.id) {
        if (!showLikers || !isOwnStatus || isGroupFeed) return@LaunchedEffect
        loadingLikers = true
        likers = runCatching { StatusExtrasApi.likers(context, status.id) }.getOrElse { emptyList() }
        loadingLikers = false
    }

    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)
    ) {
        StatusContactSwipeBox(
            onSwipeLeft = {
                adjacentStatusGroup(siblingGroups, group.userId, swipeLeft = true)?.let { onSwipeToGroup?.invoke(it) }
            },
            onSwipeRight = {
                adjacentStatusGroup(siblingGroups, group.userId, swipeLeft = false)?.let { onSwipeToGroup?.invoke(it) }
            }
        ) {
        Box(Modifier.fillMaxSize().background(statusBackgroundColor(status.backgroundColor))) {
            val mediaUrl = status.mediaUrl
            if (mediaUrl != null) {
                if (status.mediaType == "video") {
                    StatusVideo(
                        url = absoluteMediaUrl(mediaUrl),
                        modifier = Modifier.fillMaxSize(),
                        onCompleted = {
                            if (safeIndex < group.statuses.lastIndex) index = safeIndex + 1 else onClose()
                        }
                    )
                } else {
                    AsyncImage(
                        model = absoluteMediaUrl(mediaUrl),
                        contentDescription = "Status media",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }
            Box(
                Modifier.fillMaxSize().background(
                    Brush.verticalGradient(
                        listOf(
                            Color.Black.copy(alpha = 0.55f),
                            Color.Transparent,
                            Color.Black.copy(alpha = 0.7f)
                        )
                    )
                )
            )
            Row(Modifier.fillMaxSize()) {
                Box(
                    Modifier.weight(1f).fillMaxHeight()
                        .clickable(
                            interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                            indication = null
                        ) {
                            if (safeIndex > 0) index = safeIndex - 1
                        }
                )
                Box(
                    Modifier.weight(1f).fillMaxHeight()
                        .clickable(
                            interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                            indication = null
                        ) {
                            if (safeIndex < group.statuses.lastIndex) {
                                index = safeIndex + 1
                            } else {
                                onClose()
                            }
                        }
                )
            }
            Column(
                Modifier.fillMaxSize().systemBarsPadding().imePadding()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                if (status.mediaType == "video") {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        group.statuses.forEachIndexed { segment, _ ->
                            Box(
                                Modifier.weight(1f).height(3.dp).clip(CircleShape)
                                    .background(Color.White.copy(alpha = if (segment <= safeIndex) 0.95f else 0.28f))
                            )
                        }
                    }
                } else {
                    StatusProgressSegments(
                        total = group.statuses.size,
                        currentIndex = safeIndex,
                        durationMs = 6000,
                        paused = paused,
                        onFinished = { if (safeIndex < group.statuses.lastIndex) index = safeIndex + 1 else onClose() }
                    )
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StatusAvatar(
                        avatar = authorAvatar,
                        name = authorName,
                        viewed = true,
                        size = 40
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            authorName,
                            color = Color.White,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            statusAge(status.createdAt) +
                                statusExpiryLabel(status.createdAt, status.expiresAt).let { if (it.isNotBlank()) " · $it" else "" } +
                                if (isGroupFeed) " · " + (group.title?.takeIf { it.isNotBlank() } ?: "Group") else "",
                            color = Color.White.copy(alpha = 0.7f),
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    IconButton(onClick = shareStatus, enabled = !sharingStatus) {
                        if (sharingStatus) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White)
                        } else {
                            Icon(Icons.Filled.Share, contentDescription = "Share status media", tint = Color.White)
                        }
                    }
                    IconButton(onClick = onClose) {
                        Icon(Icons.Filled.Close, contentDescription = "Close status", tint = Color.White)
                    }
                }
                Spacer(Modifier.weight(1f))
                if (status.text.isNotBlank()) {
                    Text(
                        status.text,
                        color = Color.White,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 18.dp)
                    )
                }
                Spacer(Modifier.height(8.dp))
                if ((showViewers || showLikers) && isOwnStatus) {
                    Column(
                        Modifier.fillMaxWidth()
                            .heightIn(max = 280.dp)
                            .clip(RoundedCornerShape(20.dp))
                            .background(Color.Black.copy(alpha = 0.82f))
                            .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(20.dp))
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 4.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                if (showLikers) "Liked by ${likers.size}" else "Viewed by ${viewers.size}",
                                color = Color.White,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Spacer(Modifier.weight(1f))
                            IconButton(onClick = { showViewers = false; showLikers = false }) {
                                Icon(
                                    Icons.Filled.Close,
                                    contentDescription = "Close viewers",
                                    tint = Color.White.copy(alpha = 0.7f)
                                )
                            }
                        }
                        when {
                            showLikers && loadingLikers -> LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth(),
                                color = FlopramPalette.accent,
                                trackColor = Color.White.copy(alpha = 0.08f)
                            )
                            showLikers && likers.isEmpty() -> Text(
                                "No likes yet",
                                color = Color.White.copy(alpha = 0.5f),
                                fontSize = 12.sp,
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(16.dp)
                            )
                            showLikers -> LazyColumn(Modifier.heightIn(max = 220.dp)) {
                                items(likers, key = { it.id }) { liker ->
                                    Row(
                                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        FlopramAvatar(liker.avatar, liker.username, size = 34.dp)
                                        Spacer(Modifier.width(10.dp))
                                        Text(
                                            liker.username,
                                            color = Color.White,
                                            fontSize = 13.sp,
                                            modifier = Modifier.weight(1f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(statusAge(liker.createdAt), color = Color.White.copy(alpha = 0.5f), fontSize = 11.sp)
                                    }
                                }
                            }
                            loadingViewers -> LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth(),
                                color = FlopramPalette.accent,
                                trackColor = Color.White.copy(alpha = 0.08f)
                            )
                            viewers.isEmpty() -> Text(
                                "No views yet",
                                color = Color.White.copy(alpha = 0.5f),
                                fontSize = 12.sp,
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(16.dp)
                            )
                            else -> LazyColumn(Modifier.heightIn(max = 220.dp)) {
                                items(viewers, key = { it.id }) { viewer ->
                                    Row(
                                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        FlopramAvatar(viewer.avatar, viewer.username, size = 34.dp)
                                        Spacer(Modifier.width(10.dp))
                                        Text(
                                            viewer.username,
                                            color = Color.White,
                                            fontSize = 13.sp,
                                            modifier = Modifier.weight(1f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            statusAge(viewer.createdAt),
                                            color = Color.White.copy(alpha = 0.5f),
                                            fontSize = 11.sp
                                        )
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (isOwnStatus) {
                        if (isGroupFeed) {
                            GroupStatusViewerPanel(
                                status = status,
                                isOwnStatus = true,
                                groupTitle = group.title?.takeIf { it.isNotBlank() } ?: "Group",
                                likeBusy = false,
                                onToggleLike = {}
                            )
                        } else {
                            Row(
                                Modifier.clip(FlopramPillShape)
                                    .background(Color.White.copy(alpha = 0.1f))
                                    .clickable { showLikers = false; showViewers = !showViewers }
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Filled.Visibility,
                                    contentDescription = null,
                                    tint = Color.White,
                                    modifier = Modifier.size(17.dp)
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    "${status.viewCount} " + if (status.viewCount == 1) "view" else "views",
                                    color = Color.White,
                                    fontSize = 12.sp
                                )
                            }
                            Spacer(Modifier.width(7.dp))
                            Row(
                                Modifier.clip(FlopramPillShape)
                                    .background(Color.White.copy(alpha = 0.1f))
                                    .clickable { showViewers = false; showLikers = true }
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Filled.Favorite, contentDescription = null, tint = Color(0xFFFF6B88), modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("${status.likeCount} likes", color = Color.White, fontSize = 12.sp)
                            }
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = {
                        val sharedValue = status.mediaUrl?.let { absoluteMediaUrl(it) }
                            ?: status.text.ifBlank { "A Flopram status update" }
                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, sharedValue)
                        }
                        runCatching { context.startActivity(Intent.createChooser(shareIntent, "Share update")) }
                    }) {
                        Icon(Icons.Filled.Share, contentDescription = "Share update", tint = Color.White)
                    }
                    if (isOwnStatus) {
                        IconButton(onClick = { confirmDelete = true }) {
                            Icon(Icons.Filled.DeleteOutline, contentDescription = "Delete status", tint = Color.White)
                        }
                    }
                }
                if (!isOwnStatus) {
                    Spacer(Modifier.height(8.dp))
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (isGroupFeed) {
                            StatusLikeButton(
                                liked = status.liked,
                                likeCount = status.likeCount,
                                busy = status.id in groupLikeBusyIds,
                                onLike = { onLikeGroupStatus?.invoke(status.id) }
                            )
                            Spacer(Modifier.width(8.dp))
                        } else {
                            StatusLikeButton(
                                liked = status.liked,
                                likeCount = status.likeCount,
                                busy = false,
                                onLike = { onLikeStatus(status.id) }
                            )
                            Spacer(Modifier.width(8.dp))
                        }
                        BasicTextField(
                            value = replyText,
                            onValueChange = { if (it.length <= 500) replyText = it },
                            textStyle = TextStyle(color = Color.White, fontSize = 14.sp),
                            cursorBrush = SolidColor(Color.White),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                            keyboardActions = KeyboardActions(onSend = { sendReply() }),
                            modifier = Modifier.weight(1f),
                            decorationBox = { innerTextField ->
                                Box(
                                    Modifier.clip(FlopramPillShape)
                                        .background(Color.White.copy(alpha = 0.12f))
                                        .padding(horizontal = 14.dp, vertical = 10.dp)
                                ) {
                                    if (replyText.isEmpty()) {
                                        Text(
                                            "Reply to $authorName…",
                                            color = Color.White.copy(alpha = 0.45f),
                                            fontSize = 14.sp
                                        )
                                    }
                                    innerTextField()
                                }
                            }
                        )
                        if (replyText.isNotBlank()) {
                            Spacer(Modifier.width(8.dp))
                            IconButton(
                                onClick = sendReply,
                                modifier = Modifier.size(40.dp).clip(CircleShape).background(FlopramPalette.primary)
                            ) {
                                Icon(
                                    Icons.Filled.Send,
                                    contentDescription = "Send reply",
                                    tint = Color.White,
                                    modifier = Modifier.size(19.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
        }
    }

    if (confirmDelete) {
        FlopramDialog(
            title = "Delete status?",
            message = if (isGroupFeed) {
                "This update will be removed for everyone in the group."
            } else {
                "This update will be removed for everyone."
            },
            onDismissRequest = { confirmDelete = false },
            confirmLabel = "Delete",
            onConfirm = {
                confirmDelete = false
                if (isGroupFeed) onDeleteGroupStatus(status.id) else onDeleteStatus(status.id)
            },
            destructive = true
        )
    }
}

@Composable
private fun StatusVideo(url: String, modifier: Modifier = Modifier, onCompleted: () -> Unit) {
    AndroidView(
        modifier = modifier,
        factory = { context ->
            VideoView(context).apply {
                setOnPreparedListener { player ->
                    player.isLooping = false
                    player.setVolume(1f, 1f)
                    start()
                }
                setOnCompletionListener { onCompleted() }
                setVideoURI(Uri.parse(url))
                tag = url
            }
        },
        update = { view ->
            if (view.tag != url) {
                view.tag = url
                view.setOnCompletionListener { onCompleted() }
                view.setVideoURI(Uri.parse(url))
            }
        }
    )
}

@Composable
private fun ChannelsScreen(
    myChannels: List<NativeChannel>,
    discoverChannels: List<NativeChannel>,
    loading: Boolean,
    error: String?,
    onRefresh: () -> Unit,
    onOpenChannel: (NativeChannel) -> Unit,
    onToggleFollow: (NativeChannel) -> Unit,
    onSaveChannel: suspend (String?, String, String, Uri?) -> Unit,
    embedded: Boolean = false,
    createRequest: Int = 0,
    modifier: Modifier = Modifier
) {
    var selected by remember { mutableStateOf("Following") }
    var query by remember { mutableStateOf("") }
    var showCreate by remember { mutableStateOf(false) }
    LaunchedEffect(createRequest) { if (createRequest > 0) showCreate = true }
    val source = if (selected == "Following") myChannels else discoverChannels
    val visible = remember(source, query) {
        val normalized = query.trim()
        if (normalized.isEmpty()) source
        else source.filter {
            it.name.contains(normalized, true) ||
                it.description.contains(normalized, true) ||
                it.creatorName.contains(normalized, true)
        }
    }
    Column(modifier.fillMaxSize()) {
        if (!embedded) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Channels", color = FlopramPalette.textPrimary, fontSize = 25.sp, fontWeight = FontWeight.SemiBold)
                    Text("Follow creators and public updates", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                }
                IconButton(
                    onClick = { showCreate = true },
                    modifier = Modifier.size(40.dp).clip(CircleShape).background(FlopramPalette.primary)
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "Create channel", tint = Color.White)
                }
            }
        }
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 22.dp)) {
            listOf("Following", "Discover").forEachIndexed { index, value ->
                SegmentedButton(
                    selected = selected == value,
                    onClick = { selected = value },
                    shape = SegmentedButtonDefaults.itemShape(index, 2)
                ) { Text(value) }
            }
        }
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 10.dp),
            placeholder = { Text("Search channels…", color = FlopramPalette.textSecondary) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
            singleLine = true,
            shape = RoundedCornerShape(20.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider,
                cursorColor = FlopramPalette.accent
            )
        )
        if (loading) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let {
            Text(
                it,
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp)
            )
        }
        if (visible.isEmpty() && !loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(28.dp)) {
                    Icon(Icons.Filled.ViewColumn, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(44.dp))
                    Spacer(Modifier.height(12.dp))
                    Text(
                        when {
                            query.isNotBlank() -> "No matching channels"
                            selected == "Following" -> "No followed channels yet"
                            else -> "No channels to discover yet"
                        },
                        color = FlopramPalette.textPrimary,
                        fontSize = 18.sp
                    )
                    Text(
                        if (selected == "Following") {
                            "Channels you follow or create will appear here."
                        } else {
                            "Public channels created on Flopram appear here."
                        },
                        color = FlopramPalette.textSecondary,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 4.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                items(visible, key = { it.id }) { channel ->
                    ChannelRow(
                        channel = channel,
                        onOpen = { onOpenChannel(channel) },
                        onToggleFollow = { onToggleFollow(channel) }
                    )
                }
            }
        }
    }

    if (showCreate) {
        ChannelEditorSheet(
            existing = null,
            onDismiss = { showCreate = false },
            onSave = { name, description, avatar ->
                onSaveChannel(null, name, description, avatar)
                showCreate = false
                onRefresh()
            }
        )
    }
}

@Composable
private fun ChannelRow(
    channel: NativeChannel,
    onOpen: () -> Unit,
    onToggleFollow: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
            .background(FlopramPalette.surface)
            .clickable(onClick = onOpen)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (!channel.avatar.isNullOrBlank()) {
            AsyncImage(
                model = absoluteMediaUrl(channel.avatar),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(48.dp).clip(RoundedCornerShape(16.dp))
            )
        } else {
            Box(
                Modifier.size(48.dp).clip(RoundedCornerShape(16.dp))
                    .background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))),
                contentAlignment = Alignment.Center
            ) { Text(channel.name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 19.sp) }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(channel.name, color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (channel.description.isNotBlank()) {
                Text(channel.description, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Text(
                channel.creatorName + " · " + channel.followerCount + " follower" + (if (channel.followerCount == 1) "" else "s"),
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp
            )
        }
        Spacer(Modifier.width(8.dp))
        when {
            channel.isOwner -> Text("Owner", color = FlopramPalette.textSecondary, fontSize = 11.sp)
            channel.isFollowing -> OutlinedButton(
                onClick = onToggleFollow,
                shape = RoundedCornerShape(14.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
            ) { Text("Following", fontSize = 11.sp) }
            else -> Button(
                onClick = onToggleFollow,
                shape = RoundedCornerShape(14.dp),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)
            ) { Text("Follow", fontSize = 11.sp) }
        }
    }
}

@Composable
private fun ChannelDetailScreen(
    channel: NativeChannel,
    messages: List<NativeChannelMessage>,
    loading: Boolean,
    draft: String,
    error: String?,
    onDraft: (String) -> Unit,
    onSend: () -> Unit,
    onToggleFollow: (NativeChannel) -> Unit,
    onSaveChannel: suspend (String?, String, String, Uri?) -> Unit,
    onDeleteChannel: suspend (String) -> Unit,
    onAttach: (NativeChannel, Uri, String) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showOptions by remember { mutableStateOf(false) }
    var showEditor by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var actionError by remember { mutableStateOf<String?>(null) }
    var pendingMedia by remember { mutableStateOf<Uri?>(null) }
    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) pendingMedia = picked
    }
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (!channel.avatar.isNullOrBlank()) {
                AsyncImage(
                    model = absoluteMediaUrl(channel.avatar),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(46.dp).clip(RoundedCornerShape(15.dp))
                )
            } else {
                Box(
                    Modifier.size(46.dp).clip(RoundedCornerShape(15.dp))
                        .background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))),
                    contentAlignment = Alignment.Center
                ) { Text(channel.name.take(1).uppercase(), color = Color.White, fontWeight = FontWeight.Bold) }
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(channel.name, color = FlopramPalette.textPrimary, fontSize = 19.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    channel.creatorName + " · " + channel.followerCount + " follower" + (if (channel.followerCount == 1) "" else "s") + " · " + channel.messageCount + " posts",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp
                )
            }
            IconButton(onClick = {
                val url = "https://flopram.vercel.app/invite/channel/${channel.id}"
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, "Follow ${channel.name} on Flopram: $url")
                }
                runCatching { context.startActivity(Intent.createChooser(share, "Share channel invite")) }
            }) {
                Icon(Icons.Filled.Share, contentDescription = "Share channel invite", tint = FlopramPalette.textSecondary)
            }
            if (!channel.isOwner) {
                if (channel.isFollowing) {
                    OutlinedButton(onClick = { onToggleFollow(channel) }, shape = RoundedCornerShape(14.dp)) {
                        Text("Following", fontSize = 11.sp)
                    }
                } else {
                    Button(onClick = { onToggleFollow(channel) }, shape = RoundedCornerShape(14.dp)) {
                        Text("Follow", fontSize = 11.sp)
                    }
                }
            } else {
                IconButton(onClick = { showOptions = true }) {
                    Icon(Icons.Filled.MoreVert, contentDescription = "Channel options", tint = FlopramPalette.textSecondary)
                }
            }
        }
        actionError?.let {
            Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
        }
        if (channel.description.isNotBlank()) {
            Text(
                channel.description,
                color = FlopramPalette.textSecondary,
                fontSize = 13.sp,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp)
            )
        }
        if (loading) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let {
            Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
        }
        if (messages.isEmpty() && !loading) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(28.dp)) {
                    Icon(Icons.Filled.ViewColumn, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(42.dp))
                    Spacer(Modifier.height(12.dp))
                    Text("No posts yet", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                    Text(
                        if (channel.isOwner) "Share the first update with your followers." else "Posts from this channel will appear here.",
                        color = FlopramPalette.textSecondary,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            LazyColumn(
                Modifier.weight(1f),
                contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 10.dp, bottom = 14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(messages, key = { it.id }) { message ->
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
                            .background(FlopramPalette.surface)
                            .padding(14.dp)
                    ) {
                        if (message.text.isNotBlank()) {
                            Text(message.text, color = FlopramPalette.textPrimary, fontSize = 15.sp)
                        }
                        message.mediaUrl?.let { media ->
                            Spacer(Modifier.height(8.dp))
                            AsyncImage(
                                model = absoluteMediaUrl(media),
                                contentDescription = "Channel attachment",
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp).clip(RoundedCornerShape(14.dp))
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            statusAge(message.createdAt),
                            color = FlopramPalette.textSecondary,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }
        if (channel.isOwner) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = { mediaPicker.launch("image/*") },
                    enabled = !loading,
                    modifier = Modifier.size(44.dp).clip(CircleShape).background(FlopramPalette.surface)
                ) {
                    Icon(Icons.Filled.AddPhotoAlternate, contentDescription = "Attach image to post", tint = FlopramPalette.textPrimary)
                }
                Spacer(Modifier.width(8.dp))
                OutlinedTextField(
                    value = draft,
                    onValueChange = onDraft,
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Post an update…", color = FlopramPalette.textSecondary) },
                    maxLines = 4,
                    shape = RoundedCornerShape(20.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                        focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider,
                        cursorColor = FlopramPalette.accent
                    )
                )
                Spacer(Modifier.width(8.dp))
                IconButton(
                    onClick = onSend,
                    enabled = draft.isNotBlank() && !loading,
                    modifier = Modifier.size(48.dp).clip(CircleShape).background(FlopramPalette.primary)
                ) {
                    Icon(Icons.Filled.Send, contentDescription = "Send post", tint = Color.White)
                }
            }
        } else {
            Text(
                "Only the channel owner can post.",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp)
            )
        }
    }

    if (showOptions) {
        FlopramSheet(
            title = "Channel options",
            subtitle = channel.name,
            onDismissRequest = { showOptions = false }
        ) {
            FlopramActionRow(
                label = "Edit channel",
                icon = Icons.Filled.Edit,
                supporting = "Name, description and photo",
                onClick = {
                    showOptions = false
                    showEditor = true
                }
            )
            FlopramActionRow(
                label = "Delete channel",
                icon = Icons.Filled.Delete,
                supporting = "Remove it for every follower",
                destructive = true,
                onClick = {
                    showOptions = false
                    showDeleteConfirm = true
                }
            )
        }
    }

    if (showEditor) {
        ChannelEditorSheet(
            existing = channel,
            onDismiss = { showEditor = false },
            onSave = { name, description, avatar ->
                onSaveChannel(channel.id, name, description, avatar)
                showEditor = false
            }
        )
    }

    if (showDeleteConfirm) {
        FlopramDialog(
            title = "Delete “${channel.name}”?",
            message = "The channel and its posts are removed for every follower. This cannot be undone.",
            onDismissRequest = { if (!deleting) showDeleteConfirm = false },
            confirmLabel = if (deleting) "Deleting…" else "Delete channel",
            onConfirm = {
                if (deleting) return@FlopramDialog
                scope.launch {
                    deleting = true
                    actionError = null
                    try {
                        onDeleteChannel(channel.id)
                        showDeleteConfirm = false
                    } catch (e: Exception) {
                        actionError = e.message ?: "This channel could not be deleted."
                        showDeleteConfirm = false
                    } finally {
                        deleting = false
                    }
                }
            },
            confirmEnabled = !deleting,
            destructive = true
        )
    }

    pendingMedia?.let { uri ->
        ImageEditorDialog(
            sourceUri = uri,
            onCancel = { pendingMedia = null },
            onDone = { edited ->
                pendingMedia = null
                onAttach(channel, edited, draft)
                onDraft("")
            }
        )
    }
}

@Composable
private fun ChannelEditorSheet(
    existing: NativeChannel?,
    onDismiss: () -> Unit,
    onSave: suspend (String, String, Uri?) -> Unit
) {
    var name by remember(existing?.id) { mutableStateOf(existing?.name.orEmpty()) }
    var description by remember(existing?.id) { mutableStateOf(existing?.description.orEmpty()) }
    var avatarUri by remember(existing?.id) { mutableStateOf<Uri?>(null) }
    var editingAvatar by remember { mutableStateOf<Uri?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) editingAvatar = picked
    }

    FlopramSheet(
        title = if (existing == null) "New channel" else "Edit channel",
        subtitle = "Public updates your followers can read.",
        onDismissRequest = { if (!saving) onDismiss() }
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(64.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(FlopramPalette.surface)
                    .border(1.dp, FlopramPalette.divider, RoundedCornerShape(20.dp)),
                contentAlignment = Alignment.Center
            ) {
                val preview: Any? = avatarUri ?: existing?.avatar?.takeIf { it.isNotBlank() }?.let { absoluteMediaUrl(it) }
                if (preview != null) {
                    AsyncImage(
                        model = preview,
                        contentDescription = "Channel photo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Text(name.take(1).uppercase().ifBlank { "C" }, color = FlopramPalette.textPrimary, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                }
            }
            Spacer(Modifier.width(12.dp))
            OutlinedButton(onClick = { picker.launch("image/*") }, shape = FlopramPillShape, enabled = !saving) {
                Icon(Icons.Filled.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (avatarUri == null && existing?.avatar.isNullOrBlank()) "Add photo" else "Change photo")
            }
        }
        Spacer(Modifier.height(6.dp))
        OutlinedTextField(
            value = name,
            onValueChange = { if (!saving) name = it.take(60) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("Channel name") },
            shape = RoundedCornerShape(14.dp)
        )
        OutlinedTextField(
            value = description,
            onValueChange = { if (!saving) description = it.take(240) },
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            maxLines = 4,
            label = { Text("Description") },
            shape = RoundedCornerShape(14.dp)
        )
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
        Row(Modifier.fillMaxWidth().imePadding(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(
                onClick = onDismiss,
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape,
                enabled = !saving
            ) { Text("Cancel") }
            Button(
                onClick = {
                    if (saving || name.trim().isBlank()) return@Button
                    saving = true
                    error = null
                    scope.launch {
                        try {
                            onSave(name.trim(), description.trim(), avatarUri)
                            saving = false
                        } catch (e: Exception) {
                            error = e.message ?: "The channel could not be saved."
                            saving = false
                        }
                    }
                },
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape,
                enabled = !saving && name.trim().isNotBlank()
            ) {
                if (saving) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                else Text(if (existing == null) "Create" else "Update")
            }
        }
    }

    editingAvatar?.let { uri ->
        ImageEditorDialog(
            sourceUri = uri,
            onCancel = { editingAvatar = null },
            onDone = { edited ->
                editingAvatar = null
                avatarUri = edited
            }
        )
    }
}

@Composable
private fun CallsScreen(
    callHistory: List<NativeCallRecord>,
    contacts: List<NativeContact>,
    loadError: String?,
    onStartCall: (String?, String, String, String?, CallMediaType) -> Unit
) {
    var section by remember { mutableStateOf("Recent") }
    var search by remember { mutableStateOf("") }
    val favorites = remember { mutableStateListOf<String>() }
    val normalized = search.trim()
    val rows = when (section) {
        "Contacts" -> contacts.filter { normalized.isEmpty() || it.username.contains(normalized, true) }
        "Favorites" -> contacts.filter { it.id in favorites && (normalized.isEmpty() || it.username.contains(normalized, true)) }
        else -> callHistory.filter { normalized.isEmpty() || it.peerName.contains(normalized, true) }.map { it }
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Button(
                onClick = { section = "Contacts" },
                modifier = Modifier.weight(1f).height(54.dp),
                shape = RoundedCornerShape(28.dp),
                colors = ButtonDefaults.buttonColors(containerColor = FlopramPalette.primary)
            ) {
                Icon(Icons.Filled.Call, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("Start Call", fontSize = 17.sp)
            }
            Spacer(Modifier.width(10.dp))
            IconButton(onClick = { section = "Contacts" }, modifier = Modifier.size(52.dp).clip(CircleShape).background(FlopramPalette.surface)) {
                Icon(Icons.Filled.Tune, contentDescription = "Call filters", tint = FlopramPalette.textPrimary)
            }
        }
        Spacer(Modifier.height(14.dp))
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            listOf("Recent", "Contacts", "Favorites").forEachIndexed { index, value ->
                SegmentedButton(selected = section == value, onClick = { section = value }, shape = SegmentedButtonDefaults.itemShape(index, 3)) { Text(value) }
            }
        }
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = search, onValueChange = { search = it }, modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Search calls…", color = FlopramPalette.textSecondary) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
            singleLine = true, shape = RoundedCornerShape(22.dp)
        )
        loadError?.let { Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
        if (section == "Recent") {
            if (callHistory.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Filled.Call, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(42.dp))
                        Spacer(Modifier.height(12.dp))
                        Text("No recent calls", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                        Text("Your call history will appear here.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    }
                }
            } else {
                LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    items(rows.filterIsInstance<NativeCallRecord>(), key = { it.id }) { call ->
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(FlopramPalette.surface).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            StatusAvatar(call.peerAvatar, call.peerName, viewed = true, size = 48)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(call.peerName, color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold)
                                Text((if (call.outgoing) "Outgoing" else "Incoming") + " · " + (if (call.type == CallMediaType.VIDEO) "Video" else "Voice"), color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                Text(call.createdAt.take(16).replace("T", " ") + " · " + (call.durationSeconds?.let { it.toString() + "s" } ?: call.status), color = FlopramPalette.textSecondary, fontSize = 11.sp)
                            }
                            Icon(if (call.outgoing) Icons.Filled.CallMade else Icons.Filled.CallReceived, contentDescription = null, tint = FlopramPalette.accent)
                            IconButton(onClick = { onStartCall(null, call.peerId, call.peerName, call.peerAvatar, CallMediaType.VOICE) }) {
                                Icon(Icons.Filled.Call, contentDescription = "Call back", tint = FlopramPalette.textPrimary)
                            }
                            IconButton(onClick = { onStartCall(null, call.peerId, call.peerName, call.peerAvatar, CallMediaType.VIDEO) }) {
                                Icon(Icons.Filled.Videocam, contentDescription = "Video call back", tint = FlopramPalette.textPrimary)
                            }
                        }
                    }
                }
            }
        } else {
            if (rows.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Text(if (section == "Favorites") "No favorite contacts yet" else "No contacts found", color = FlopramPalette.textSecondary)
                }
            } else {
                LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(rows.filterIsInstance<NativeContact>(), key = { it.id }) { contact ->
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(FlopramPalette.surface).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            StatusAvatar(contact.avatar, contact.username, viewed = true, size = 46)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(contact.username, color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold)
                                Text(if (contact.online) "Online" else "Contact", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                            IconButton(onClick = { if (contact.id in favorites) favorites.remove(contact.id) else favorites.add(contact.id) }) {
                                Icon(if (contact.id in favorites) Icons.Filled.Star else Icons.Filled.StarBorder, contentDescription = "Toggle favorite", tint = FlopramPalette.accent)
                            }
                            IconButton(onClick = { onStartCall(null, contact.id, contact.username, contact.avatar, CallMediaType.VOICE) }) {
                                Icon(Icons.Filled.Call, contentDescription = "Voice call ${contact.username}", tint = FlopramPalette.accent)
                            }
                            IconButton(onClick = { onStartCall(null, contact.id, contact.username, contact.avatar, CallMediaType.VIDEO) }) {
                                Icon(Icons.Filled.Videocam, contentDescription = "Video call ${contact.username}", tint = FlopramPalette.accent)
                            }
                        }
                    }
                }
            }
        }
    }
}

private data class GhostRoomMessage(
    val id: String,
    val text: String,
    val alias: String,
    val mine: Boolean,
    val createdAt: String
)

@Composable
private fun GhostModeScreen(
    onBack: () -> Unit,
    onAction: suspend (String, JSONObject) -> JSONObject
) {
    val scope = rememberCoroutineScope()
    var roomName by remember { mutableStateOf("My Ghost Room") }
    var expiryMinutes by remember { mutableIntStateOf(60) }
    var joinRoomId by remember { mutableStateOf("") }
    var joinCode by remember { mutableStateOf("") }
    var roomId by remember { mutableStateOf("") }
    var ghostCode by remember { mutableStateOf("") }
    var myAlias by remember { mutableStateOf("") }
    var roomTitle by remember { mutableStateOf("") }
    var expiresAt by remember { mutableStateOf("") }
    var draft by remember { mutableStateOf("") }
    var messages by remember { mutableStateOf<List<GhostRoomMessage>>(emptyList()) }
    var identities by remember { mutableStateOf<List<String>>(emptyList()) }
    var revealed by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }
    var confirmReveal by remember { mutableStateOf(false) }

    fun applyRoomSnapshot(response: JSONObject) {
        val room = response.optJSONObject("room")
        if (room != null) {
            roomTitle = room.optString("name", roomTitle)
            expiresAt = room.optString("expiresAt", expiresAt)
            revealed = room.optBoolean("revealed", revealed)
        }
        myAlias = response.optString("myAlias", myAlias)
        val array = response.optJSONArray("messages") ?: JSONArray()
        messages = buildList {
            for (i in 0 until array.length()) {
                val item = array.optJSONObject(i) ?: continue
                add(
                    GhostRoomMessage(
                        id = item.optString("id", i.toString()),
                        text = item.optString("text"),
                        alias = item.optString("alias", "Anonymous"),
                        mine = item.optBoolean("mine", false),
                        createdAt = item.optString("createdAt")
                    )
                )
            }
        }
        val people = response.optJSONArray("identities")
        if (people != null) {
            identities = buildList {
                for (i in 0 until people.length()) {
                    val person = people.optJSONObject(i) ?: continue
                    val user = person.optString("username", "Flopram user")
                    val alias = person.optString("alias")
                    add(if (alias.isBlank()) user else alias + " → " + user)
                }
            }
        }
    }

    fun refreshRoom() {
        if (roomId.isBlank()) return
        scope.launch {
            loading = true
            error = null
            try {
                val response = onAction("ghost-messages", JSONObject().put("roomId", roomId))
                applyRoomSnapshot(response)
            } catch (e: Exception) {
                error = e.message ?: "Ghost room could not be refreshed."
            } finally {
                loading = false
            }
        }
    }

    fun createRoom() {
        scope.launch {
            loading = true
            error = null
            info = null
            try {
                val created = onAction(
                    "ghost-create",
                    JSONObject().put("name", roomName.trim().ifBlank { "My Ghost Room" })
                        .put("expiryMinutes", expiryMinutes)
                )
                roomId = created.optString("roomId")
                ghostCode = created.optString("ghostToken", created.optString("ghostCode"))
                myAlias = created.optString("myAlias")
                expiresAt = created.optString("expiresAt")
                if (roomId.isBlank() || ghostCode.isBlank()) {
                    throw IllegalStateException("The server did not return the room details.")
                }
                val snapshot = onAction("ghost-messages", JSONObject().put("roomId", roomId))
                applyRoomSnapshot(snapshot)
                info = "Room created. Share the room ID and code with the person you want to invite."
            } catch (e: Exception) {
                error = e.message ?: "Ghost room could not be created."
                roomId = ""
            } finally {
                loading = false
            }
        }
    }

    fun joinRoom() {
        scope.launch {
            loading = true
            error = null
            info = null
            try {
                val id = joinRoomId.trim()
                val code = joinCode.trim()
                if (id.isBlank() || code.isBlank()) {
                    throw IllegalArgumentException("Enter both the room ID and its code.")
                }
                val joined = onAction(
                    "ghost-join",
                    JSONObject().put("roomId", id).put("code", code)
                )
                roomId = joined.optString("roomId", id)
                ghostCode = code
                myAlias = joined.optString("myAlias")
                expiresAt = joined.optString("expiresAt")
                revealed = joined.optBoolean("revealed", false)
                val snapshot = onAction("ghost-messages", JSONObject().put("roomId", roomId))
                applyRoomSnapshot(snapshot)
                info = "You joined the room as " + myAlias + "."
            } catch (e: Exception) {
                error = e.message ?: "Could not join this Ghost room."
                roomId = ""
            } finally {
                loading = false
            }
        }
    }

    fun sendMessage() {
        val text = draft.trim()
        if (text.isBlank() || roomId.isBlank() || sending) return
        scope.launch {
            sending = true
            error = null
            try {
                onAction("ghost-send", JSONObject().put("roomId", roomId).put("text", text))
                draft = ""
                val snapshot = onAction("ghost-messages", JSONObject().put("roomId", roomId))
                applyRoomSnapshot(snapshot)
            } catch (e: Exception) {
                error = e.message ?: "Ghost message could not be sent."
            } finally {
                sending = false
            }
        }
    }

    fun revealIdentities() {
        scope.launch {
            loading = true
            error = null
            try {
                val response = onAction("ghost-reveal", JSONObject().put("roomId", roomId))
                revealed = response.optBoolean("revealed", true)
                val people = response.optJSONArray("identities")
                identities = if (people == null) emptyList() else buildList {
                    for (i in 0 until people.length()) {
                        val person = people.optJSONObject(i) ?: continue
                        val alias = person.optString("alias")
                        val username = person.optString("username", "Flopram user")
                        add(if (alias.isBlank()) username else alias + " → " + username)
                    }
                }
                info = "Room identities have been revealed to all participants."
                val snapshot = onAction("ghost-messages", JSONObject().put("roomId", roomId))
                applyRoomSnapshot(snapshot)
            } catch (e: Exception) {
                error = e.message ?: "Identities could not be revealed."
            } finally {
                loading = false
                confirmReveal = false
            }
        }
    }

    Column(
        Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            "Temporary rooms with rotating-style aliases",
            color = FlopramPalette.textSecondary,
            fontSize = 12.sp
        )
        SettingsInfoCard(
            "Important privacy limits",
            "Ghost Mode masks participant names with aliases inside the room and sets an expiry time. The server still authenticates accounts and processes/stores messages. It is not end-to-end encrypted and does not guarantee anonymity. Revealing identities is irreversible for everyone in the room."
        )

        if (roomId.isBlank()) {
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item {
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                            .background(FlopramPalette.surface).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Create a Ghost room", color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(
                            value = roomName,
                            onValueChange = { roomName = it.take(50) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            label = { Text("Room name") }
                        )
                        Text("Room expiry", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            listOf(listOf(15, 60, 180), listOf(720, 1440)).forEach { row ->
                                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    row.forEach { minutes ->
                                        FilterChip(
                                            selected = expiryMinutes == minutes,
                                            onClick = { expiryMinutes = minutes },
                                            label = { Text(when (minutes) {
                                                15 -> "15 min"
                                                60 -> "1 hour"
                                                180 -> "3 hours"
                                                720 -> "12 hours"
                                                else -> "24 hours"
                                            }) }
                                        )
                                    }
                                }
                            }
                        }
                        Button(
                            enabled = !loading && roomName.trim().isNotBlank(),
                            onClick = { createRoom() },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (loading) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            else Icon(Icons.Filled.Add, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Create room")
                        }
                    }
                }
                item {
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                            .background(FlopramPalette.surface).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Join a Ghost room", color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(
                            value = joinRoomId,
                            onValueChange = { joinRoomId = it.take(100) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            label = { Text("Room ID") }
                        )
                        OutlinedTextField(
                            value = joinCode,
                            onValueChange = { joinCode = it.filter(Char::isLetterOrDigit).take(8) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            label = { Text("Room code") }
                        )
                        Button(
                            enabled = !loading && joinRoomId.isNotBlank() && joinCode.length == 8,
                            onClick = { joinRoom() },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Filled.Login, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Join room")
                        }
                    }
                }
            }
        } else {
            Column(
                Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(roomTitle.ifBlank { "Ghost room" }, color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                            Text("You appear as " + myAlias, color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        }
                    }
                    Text("Room ID: " + roomId, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                    Text("Room code: " + ghostCode, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                    if (expiresAt.isNotBlank()) Text("Expires: " + expiresAt, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                }

                if (revealed) {
                    SettingsInfoCard("Identities revealed", "All participants can now see the account identities associated with their aliases.")
                    if (identities.isNotEmpty()) {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                                .background(FlopramPalette.surface).padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            identities.forEach { Text(it, color = FlopramPalette.textPrimary, fontSize = 12.sp) }
                        }
                    }
                }

                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(Color(0x66101827)).padding(10.dp),
                    contentPadding = PaddingValues(vertical = 5.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (messages.isEmpty()) {
                        item {
                            Text(
                                if (loading) "Loading messages…" else "No messages yet. Share the room code to invite a participant.",
                                color = FlopramPalette.textSecondary,
                                fontSize = 12.sp,
                                modifier = Modifier.fillMaxWidth().padding(vertical = 25.dp),
                                textAlign = androidx.compose.ui.text.style.TextAlign.Center
                            )
                        }
                    }
                    items(messages, key = { it.id }) { message ->
                        Column(
                            Modifier.fillMaxWidth(),
                            horizontalAlignment = if (message.mine) Alignment.End else Alignment.Start
                        ) {
                            Text(
                                if (message.mine) "You · " + message.alias else message.alias,
                                color = FlopramPalette.textSecondary,
                                fontSize = 10.sp
                            )
                            Box(
                                Modifier.widthIn(max = 300.dp).clip(RoundedCornerShape(14.dp))
                                    .background(if (message.mine) Color(0x332F7BFF) else Color(0xFF172338))
                                    .padding(horizontal = 12.dp, vertical = 9.dp)
                            ) {
                                Text(message.text, color = FlopramPalette.textPrimary, fontSize = 14.sp)
                            }
                        }
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { if (it.length <= 2000) draft = it },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("Message this room…") },
                        maxLines = 4
                    )
                    IconButton(
                        enabled = draft.isNotBlank() && !sending,
                        onClick = { sendMessage() }
                    ) {
                        Icon(Icons.Filled.Send, contentDescription = "Send Ghost message", tint = FlopramPalette.primary)
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        enabled = !loading,
                        onClick = {
                            roomId = ""
                            ghostCode = ""
                            myAlias = ""
                            roomTitle = ""
                            expiresAt = ""
                            messages = emptyList()
                            identities = emptyList()
                            revealed = false
                            draft = ""
                            info = "You left this room on this device. The server room remains until it expires."
                        },
                        modifier = Modifier.weight(1f)
                    ) { Text("Leave on this device") }
                    if (!revealed) {
                        OutlinedButton(
                            enabled = !loading,
                            onClick = { confirmReveal = true },
                            modifier = Modifier.weight(1f)
                        ) { Text("Reveal identities") }
                    }
                }
            }
        }

        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
        info?.let { Text(it, color = FlopramPalette.success, fontSize = 12.sp) }
    }

    if (confirmReveal) {
        FlopramDialog(
            title = "Reveal all identities?",
            message = "This permanently reveals the Flopram accounts behind participant aliases to everyone in this room. The action cannot be undone.",
            onDismissRequest = { confirmReveal = false },
            confirmLabel = "Reveal identities",
            onConfirm = { revealIdentities() },
            destructive = true
        )
    }
}



@Composable
private fun AiToolsScreen(
    onAction: suspend (String, JSONObject) -> JSONObject
) {
    val scope = rememberCoroutineScope()
    val languages = listOf("English", "Spanish", "French", "German", "Portuguese", "Arabic", "Hindi", "Chinese", "Japanese")
    var selectedTool by remember { mutableStateOf("Smart replies") }
    var message by remember { mutableStateOf("") }
    var contextText by remember { mutableStateOf("") }
    var language by remember { mutableStateOf("English") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    var suggestions by remember { mutableStateOf<List<String>>(emptyList()) }
    var translated by remember { mutableStateOf("") }

    fun runTool() {
        val input = message.trim()
        if (input.isBlank() || busy) return
        scope.launch {
            busy = true
            error = null
            result = null
            suggestions = emptyList()
            translated = ""
            try {
                when (selectedTool) {
                    "Smart replies" -> {
                        val transcript = JSONArray().put(
                            JSONObject().put("senderName", "Them").put("text", input)
                        )
                        val response = onAction("ai-suggest", JSONObject().put("messages", transcript))
                        val array = response.optJSONArray("suggestions") ?: JSONArray()
                        suggestions = buildList {
                            for (i in 0 until array.length()) {
                                val suggestion = array.optString(i).trim()
                                if (suggestion.isNotBlank()) add(suggestion)
                            }
                        }
                        if (suggestions.isEmpty()) error = "Flopram AI did not return any suggestions."
                    }
                    "Analyze" -> {
                        result = onAction(
                            "ai-analyze",
                            JSONObject().put("message", input).put("context", contextText.trim())
                        ).optJSONObject("analysis")
                        if (result == null) error = "Flopram AI did not return an analysis."
                    }
                    "Translate" -> {
                        translated = onAction(
                            "ai-translate",
                            JSONObject().put("message", input).put("targetLanguage", language)
                        ).optString("translated")
                        if (translated.isBlank()) error = "No translation was returned."
                    }
                }
            } catch (e: Exception) {
                error = e.message ?: "Flopram AI could not complete this request."
            } finally {
                busy = false
            }
        }
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                // 4.4.6 — no in-screen "Flopram AI" title: the header
                // already shows "AI".
                Text("Smart replies, message insights and translation.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
            }
        }
        item {
            Row(
                Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                listOf("Smart replies", "Analyze", "Translate").forEach { tool ->
                    FilterChip(
                        selected = selectedTool == tool,
                        onClick = {
                            selectedTool = tool
                            result = null
                            suggestions = emptyList()
                            translated = ""
                            error = null
                        },
                        label = { Text(tool) }
                    )
                }
            }
        }
        item {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
                    .background(FlopramPalette.surface).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    when (selectedTool) {
                        "Smart replies" -> "Message to reply to"
                        "Analyze" -> "Message to analyze"
                        else -> "Text to translate"
                    },
                    color = FlopramPalette.textPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )
                OutlinedTextField(
                    value = message,
                    onValueChange = { if (it.length <= 5000) message = it },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3,
                    maxLines = 7,
                    placeholder = { Text("Paste or type a message…") }
                )
                if (selectedTool == "Analyze") {
                    OutlinedTextField(
                        value = contextText,
                        onValueChange = { if (it.length <= 5000) contextText = it },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2,
                        maxLines = 5,
                        label = { Text("Recent conversation context (optional)") }
                    )
                }
                if (selectedTool == "Translate") {
                    Text("Translate to", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        languages.chunked(3).forEach { row ->
                            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                row.forEach { item ->
                                    FilterChip(
                                        selected = language == item,
                                        onClick = { language = item },
                                        label = { Text(item, fontSize = 10.sp) }
                                    )
                                }
                            }
                        }
                    }
                    Text("Translation uses Flopram's Premium AI endpoint.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                }
                Button(
                    enabled = !busy && message.trim().isNotBlank(),
                    onClick = { runTool() },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    else Icon(Icons.Filled.AutoAwesome, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(when {
                        busy -> "Working…"
                        selectedTool == "Smart replies" -> "Suggest replies"
                        selectedTool == "Analyze" -> "Analyze message"
                        else -> "Translate"
                    })
                }
            }
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { messageText ->
            item {
                Text(messageText, color = Color(0xFFFF9C9C), fontSize = 12.sp)
            }
        }
        if (suggestions.isNotEmpty()) {
            item {
                Text("SUGGESTED REPLIES", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
            }
            items(suggestions) { suggestion ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(FlopramPalette.surface).padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(suggestion, color = FlopramPalette.textPrimary, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        message = suggestion
                        selectedTool = "Smart replies"
                    }) {
                        Icon(Icons.Filled.ContentCopy, contentDescription = "Use suggestion", tint = FlopramPalette.textSecondary)
                    }
                }
            }
        }
        if (result != null) {
            item {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp)
                ) {
                    Text("MESSAGE INSIGHTS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
                    Text("Sentiment: " + result!!.optString("sentiment", "neutral"), color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text("Intent: " + result!!.optString("intent", "info"), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    Text("Urgency: " + result!!.optString("urgency", "low"), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    Text("Confidence: " + (result!!.optDouble("confidence", 0.0) * 100).toInt() + "%", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    Text("Escalation: " + if (result!!.optBoolean("escalation")) "Suggested" else "Not suggested", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                    val advice = result!!.optJSONArray("suggestions")
                    if (advice != null) {
                        for (index in 0 until advice.length()) {
                            Text("• " + advice.optString(index), color = FlopramPalette.textPrimary, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
        if (translated.isNotBlank()) {
            item {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("TRANSLATION · " + language.uppercase(), color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.4.sp)
                    Text(translated, color = FlopramPalette.textPrimary, fontSize = 15.sp, lineHeight = 22.sp)
                }
            }
        }
    }
}

@Composable
private fun CommunitiesScreen(
    accountId: String,
    chats: List<NativeChat>,
    onOpenChat: (NativeChat) -> Unit,
    onAction: suspend (String, JSONObject) -> JSONObject,
    onUpdateCommunity: suspend (String, String, String, Uri?) -> JSONObject,
    onGroupJoined: (String) -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var showJoinByCode by remember { mutableStateOf(false) }
    var joined by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var discoverable by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var detail by remember { mutableStateOf<JSONObject?>(null) }
    var query by remember { mutableStateOf("") }
    var showJoined by remember { mutableStateOf(true) }
    var loading by remember { mutableStateOf(false) }
    var creating by remember { mutableStateOf(false) }
    var createName by remember { mutableStateOf("") }
    var createDescription by remember { mutableStateOf("") }
    var createBusy by remember { mutableStateOf(false) }
    var busyCommunityId by remember { mutableStateOf<String?>(null) }
    var showEditCommunity by remember { mutableStateOf(false) }
    var confirmDeleteCommunity by remember { mutableStateOf(false) }
    var showLinkGroupSheet by remember { mutableStateOf(false) }
    var unlinkGroupTarget by remember { mutableStateOf<JSONObject?>(null) }
    var showAddMemberSheet by remember { mutableStateOf(false) }
    var addableUsers by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var addUsersLoading by remember { mutableStateOf(false) }
    var addUserQuery by remember { mutableStateOf("") }
    var selectedNewMembers by remember { mutableStateOf<Set<String>>(emptySet()) }
    var moderatedMember by remember { mutableStateOf<JSONObject?>(null) }
    var confirmRemoveMember by remember { mutableStateOf<JSONObject?>(null) }
    var moderationBusy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }

    fun jsonArrayToList(array: JSONArray?): List<JSONObject> {
        if (array == null) return emptyList()
        return buildList {
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                add(item)
            }
        }
    }

    fun loadCommunities() {
        scope.launch {
            loading = true
            error = null
            try {
                val response = if (query.trim().length >= 2) {
                    CommunitiesPhase4Api.searchCommunities(context, query.trim())
                } else {
                    onAction("communities-list", JSONObject())
                }
                joined = jsonArrayToList(response.optJSONArray("joined"))
                discoverable = jsonArrayToList(response.optJSONArray("discoverable"))
            } catch (e: Exception) {
                error = e.message ?: "Communities could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    var firstQueryLoad by remember { mutableStateOf(true) }
    LaunchedEffect(query) {
        if (firstQueryLoad) { firstQueryLoad = false; return@LaunchedEffect }
        if (query.trim().length < 2) { loadCommunities(); return@LaunchedEffect }
        delay(400)
        loadCommunities()
    }

    fun openCommunity(item: JSONObject) {
        val id = item.optString("id")
        if (id.isBlank()) return
        selected = item
        detail = null
        error = null
        scope.launch {
            loading = true
            try {
                detail = onAction("community-detail", JSONObject().put("id", id))
            } catch (e: Exception) {
                error = e.message ?: "Community details could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    fun createCommunity() {
        val name = createName.trim()
        if (name.isBlank() || createBusy) return
        scope.launch {
            createBusy = true
            error = null
            info = null
            try {
                onAction(
                    "community-create",
                    JSONObject().put("name", name).put("description", createDescription.trim())
                )
                creating = false
                createName = ""
                createDescription = ""
                showJoined = true
                loadCommunities()
                info = "Community created."
            } catch (e: Exception) {
                error = e.message ?: "Community could not be created."
            } finally {
                createBusy = false
            }
        }
    }

    fun joinCommunity(item: JSONObject) {
        val id = item.optString("id")
        if (id.isBlank()) return
        scope.launch {
            busyCommunityId = id
            error = null
            try {
                onAction("community-join", JSONObject().put("id", id))
                loadCommunities()
                if (selected?.optString("id") == id) openCommunity(item)
                info = "You joined " + item.optString("name", "the community") + "."
            } catch (e: Exception) {
                error = e.message ?: "Could not join this community."
            } finally {
                busyCommunityId = null
            }
        }
    }

    fun leaveCommunity(item: JSONObject) {
        val id = item.optString("id")
        if (id.isBlank()) return
        scope.launch {
            busyCommunityId = id
            error = null
            try {
                onAction("community-leave", JSONObject().put("id", id))
                selected = null
                detail = null
                loadCommunities()
                info = "You left the community."
            } catch (e: Exception) {
                error = e.message ?: "Could not leave this community."
            } finally {
                busyCommunityId = null
            }
        }
    }

    LaunchedEffect(Unit) { loadCommunities() }

    val source = if (showJoined) joined else discoverable
    val filtered = remember(source, query) {
        val normalized = query.trim()
        if (normalized.isBlank()) source
        else source.filter {
            it.optString("name").contains(normalized, true) ||
                it.optString("description").contains(normalized, true)
        }
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 8.dp)) {
        if (selected == null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    // 4.4.6 — no in-screen "Communities" title: the header
                    // already shows it.
                    Text("Find people and groups around shared interests.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
            }
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = FlopramFieldShape,
                placeholder = { Text("Search communities", color = FlopramPalette.textSecondary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) }
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                FilterChip(selected = showJoined, onClick = { showJoined = true }, label = { Text("Joined · " + joined.size) })
                FilterChip(selected = !showJoined, onClick = { showJoined = false }, label = { Text("Discover · " + discoverable.size) })
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { showJoinByCode = true }) { Text("Join by code") }
                Button(onClick = { creating = true }) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Create")
                }
            }
            error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
            info?.let { Text(it, color = FlopramPalette.success, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }

            if (loading && filtered.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FlopramPalette.primary)
                }
            } else if (filtered.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(top = 24.dp), contentAlignment = Alignment.TopCenter) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(Icons.Filled.Groups, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(42.dp))
                        Spacer(Modifier.height(12.dp))
                        Text(
                            if (showJoined) "You haven't joined any communities yet." else "No communities found.",
                            color = FlopramPalette.textPrimary,
                            fontSize = 15.sp
                        )
                        Text(
                            if (showJoined) "Explore communities or create one." else "Try another search.",
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                }
            } else {
                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(start = 0.dp, top = 12.dp, end = 0.dp, bottom = 20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filtered, key = { it.optString("id") }) { item ->
                        val id = item.optString("id")
                        val counts = item.optJSONObject("_count")
                        val memberCount = counts?.optInt("members", 0) ?: 0
                        val groupCount = counts?.optInt("groups", 0) ?: 0
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
                                .background(Brush.linearGradient(listOf(Color(0xFF132B4B), Color(0xFF10202F), Color(0xFF152338))))
                                .clickable { openCommunity(item) }
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val itemAvatar = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                            Box(
                                Modifier.size(54.dp).clip(RoundedCornerShape(16.dp))
                                    .background(Brush.linearGradient(listOf(Color(0xFF2469E8), Color(0xFF24B8CB)))),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(item.optString("name").take(1).uppercase(), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                                if (itemAvatar != null) {
                                    AsyncImage(
                                        model = absoluteMediaUrl(itemAvatar),
                                        contentDescription = item.optString("name", "Community"),
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp))
                                    )
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(item.optString("name", "Community"), color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(item.optString("description").ifBlank { "A Flopram community" }, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text("$memberCount members · $groupCount groups", color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            }
                            if (!showJoined) {
                                TextButton(
                                    enabled = busyCommunityId != id,
                                    onClick = { joinCommunity(item) }
                                ) {
                                    Text(if (busyCommunityId == id) "…" else "Join")
                                }
                            } else {
                                Icon(Icons.Filled.ChevronRight, contentDescription = "View community", tint = FlopramPalette.textSecondary)
                            }
                        }
                    }
                }
            }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { selected = null; detail = null; error = null }) {
                    Icon(Icons.Filled.ArrowBack, contentDescription = "Back to communities", tint = FlopramPalette.textPrimary)
                }
                Column(Modifier.weight(1f)) {
                    Text(detail?.optString("name")?.ifBlank { selected?.optString("name").orEmpty() } ?: selected?.optString("name").orEmpty(),
                        color = FlopramPalette.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                    Text("Community details", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                }
                IconButton(onClick = {
                    val communityName = detail?.optString("name")?.takeIf { !it.isNullOrBlank() } ?: selected?.optString("name").orEmpty()
                    val url = "https://flopram.vercel.app/invite/community/${selected?.optString("id").orEmpty()}"
                    val share = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, "Join $communityName on Flopram: $url")
                    }
                    runCatching { context.startActivity(Intent.createChooser(share, "Share community invite")) }
                }) {
                    Icon(Icons.Filled.Share, contentDescription = "Share community invite", tint = FlopramPalette.textSecondary)
                }
            }
            error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
            if (detail == null && loading) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FlopramPalette.primary)
                }
            } else if (detail != null) {
                val data = detail!!
                val communityId = data.optString("id")
                val isMember = data.optBoolean("isMember", showJoined)
                val isAdmin = data.optBoolean("isAdmin", false)
                val isCreator = data.optString("creatorId") == accountId
                val members = jsonArrayToList(data.optJSONArray("members"))
                val groups = jsonArrayToList(data.optJSONArray("groups"))
                val counts = data.optJSONObject("_count")
                val announcementChat = data.optJSONObject("announcementChat")
                val announcementChatId = announcementChat?.optString("id")?.takeIf { it.isNotBlank() && it != "null" }
                val announcementAdmins = remember(data) {
                    jsonArrayToList(announcementChat?.optJSONArray("members"))
                        .filter { it.optString("role") == "admin" }
                        .mapNotNull { it.optString("userId").takeIf(String::isNotBlank) }
                        .toSet()
                }
                val communityAvatar = data.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(top = 12.dp, bottom = 18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                                .background(Brush.linearGradient(listOf(Color(0xFF1B3D6C), Color(0xFF102C3F))))
                                .padding(18.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Box(
                                    Modifier.size(56.dp).clip(RoundedCornerShape(16.dp))
                                        .background(Brush.linearGradient(listOf(Color(0xFF2469E8), Color(0xFF24B8CB)))),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(data.optString("name").take(1).uppercase().ifBlank { "C" }, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                                    if (communityAvatar != null) {
                                        AsyncImage(
                                            model = absoluteMediaUrl(communityAvatar),
                                            contentDescription = data.optString("name", "Community"),
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp))
                                        )
                                    }
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(data.optString("description").ifBlank { "A place to connect around shared interests." },
                                        color = FlopramPalette.textSecondary, fontSize = 13.sp, lineHeight = 19.sp)
                                    Text(
                                        (counts?.optInt("members", members.size) ?: members.size).toString() + " members · " +
                                            (counts?.optInt("groups", groups.size) ?: groups.size).toString() + " groups",
                                        color = FlopramPalette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium
                                    )
                                }
                            }
                            if (isMember) {
                                Text(
                                    when {
                                        isCreator -> "You are the community owner"
                                        isAdmin -> "You are a community admin"
                                        else -> "You are a member"
                                    },
                                    color = FlopramPalette.success,
                                    fontSize = 11.sp
                                )
                            }
                            if (isAdmin) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = { showEditCommunity = true },
                                        enabled = !moderationBusy,
                                        shape = FlopramPillShape
                                    ) {
                                        Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(15.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Edit", fontSize = 12.sp)
                                    }
                                    if (isCreator) {
                                        OutlinedButton(
                                            onClick = { confirmDeleteCommunity = true },
                                            enabled = !moderationBusy,
                                            shape = FlopramPillShape
                                        ) {
                                            Icon(Icons.Filled.Delete, contentDescription = null, tint = FlopramPalette.danger, modifier = Modifier.size(15.dp))
                                            Spacer(Modifier.width(6.dp))
                                            Text("Delete", color = FlopramPalette.danger, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (announcementChatId != null) {
                        val annNative = chats.firstOrNull { it.id == announcementChatId }
                        item {
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                                    .background(Color(0xFF17223B))
                                    .border(1.dp, Color(0x33F59E0B), RoundedCornerShape(16.dp))
                                    .then(if (annNative != null) Modifier.clickable { onOpenChat(annNative) } else Modifier)
                                    .padding(13.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                FlopramIconTile(Icons.Filled.Campaign, tint = FlopramPalette.warning, size = 38.dp)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        announcementChat?.optString("name")?.ifBlank { "Announcements" } ?: "Announcements",
                                        color = FlopramPalette.textPrimary,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    val latestAnn = announcementChat?.optJSONArray("messages")?.optJSONObject(0)
                                    Text(
                                        latestAnn?.optString("text")?.ifBlank { "Announcement channel" } ?: "Community announcements",
                                        color = FlopramPalette.textSecondary,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                if (annNative != null) {
                                    Icon(Icons.Filled.ChevronRight, contentDescription = "Open announcements", tint = FlopramPalette.textSecondary)
                                }
                            }
                        }
                    }
                    item {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("GROUPS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp, modifier = Modifier.weight(1f))
                            if (isAdmin) {
                                TextButton(onClick = { showLinkGroupSheet = true }, enabled = !moderationBusy) {
                                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Link group", fontSize = 12.sp)
                                }
                            }
                        }
                    }
                    if (groups.isEmpty()) {
                        item { Text("No groups have been linked to this community yet.", color = FlopramPalette.textSecondary, fontSize = 12.sp) }
                    } else {
                        items(groups, key = { it.optString("id") }) { group ->
                            val chat = group.optJSONObject("chat")
                            val chatId = chat?.optString("id").orEmpty()
                            val nativeChat = chats.firstOrNull { it.id == chatId }
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp))
                                    .background(FlopramPalette.surface)
                                    .then(if (nativeChat != null) Modifier.clickable { onOpenChat(nativeChat) } else Modifier)
                                    .padding(13.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Filled.Tag, contentDescription = null, tint = FlopramPalette.accent)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(chat?.optString("name")?.ifBlank { "Group" } ?: "Group", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    Text(
                                        chat?.optJSONArray("messages")?.optJSONObject(0)?.optString("text")?.ifBlank { "Group conversation" } ?: "Group conversation",
                                        color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis
                                    )
                                }
                                if (isAdmin) {
                                    IconButton(
                                        onClick = { unlinkGroupTarget = group },
                                        enabled = !moderationBusy,
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(Icons.Filled.Close, contentDescription = "Unlink group", tint = FlopramPalette.textSecondary, modifier = Modifier.size(16.dp))
                                    }
                                }
                                if (nativeChat != null) Icon(Icons.Filled.ChevronRight, contentDescription = "Open group", tint = FlopramPalette.textSecondary)
                            }
                        }
                    }
                    item {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("MEMBERS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp, modifier = Modifier.weight(1f))
                            if (isAdmin) {
                                TextButton(
                                    enabled = !moderationBusy,
                                    onClick = {
                                        showAddMemberSheet = true
                                        selectedNewMembers = emptySet()
                                        addUserQuery = ""
                                        addUsersLoading = true
                                        scope.launch {
                                            try {
                                                val res = onAction("chat-users", JSONObject())
                                                addableUsers = jsonArrayToList(res.optJSONArray("users"))
                                            } catch (e: Exception) {
                                                error = e.message ?: "Could not load users."
                                            } finally {
                                                addUsersLoading = false
                                            }
                                        }
                                    }
                                ) {
                                    Icon(Icons.Filled.PersonAdd, contentDescription = null, modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Add", fontSize = 12.sp)
                                }
                            }
                        }
                    }
                    if (members.isEmpty()) {
                        item { Text("Member information is not available.", color = FlopramPalette.textSecondary, fontSize = 12.sp) }
                    } else {
                        items(members.take(80), key = { it.optString("id") }) { member ->
                            val user = member.optJSONObject("user")
                            val memberUserId = member.optString("userId").ifBlank { user?.optString("id").orEmpty() }
                            val canAnnounce = memberUserId in announcementAdmins
                            val canModerateThis = isAdmin && memberUserId.isNotBlank() && memberUserId != data.optString("creatorId") && memberUserId != accountId
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                                    .background(FlopramPalette.surface)
                                    .then(if (canModerateThis) Modifier.clickable { moderatedMember = member } else Modifier)
                                    .padding(horizontal = 13.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                StatusAvatar(user?.optString("avatar"), user?.optString("username") ?: "U", viewed = true, size = 36)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        (user?.optString("username") ?: "Flopram user") + if (memberUserId == accountId) " (you)" else "",
                                        color = FlopramPalette.textPrimary,
                                        fontSize = 13.sp
                                    )
                                    if (canAnnounce && member.optString("role") != "admin") {
                                        Text("Can post announcements", color = FlopramPalette.accent, fontSize = 10.sp)
                                    }
                                }
                                Text(
                                    if (memberUserId == data.optString("creatorId")) "owner" else member.optString("role", "member"),
                                    color = FlopramPalette.textSecondary,
                                    fontSize = 10.sp
                                )
                                if (canModerateThis) {
                                    Spacer(Modifier.width(6.dp))
                                    Icon(Icons.Filled.MoreVert, contentDescription = "Moderate member", tint = FlopramPalette.textSecondary, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
                if (isMember && !isCreator) {
                    OutlinedButton(
                        enabled = busyCommunityId != communityId,
                        onClick = { leaveCommunity(data) },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(if (busyCommunityId == communityId) "Leaving…" else "Leave community") }
                } else if (!isMember) {
                    Button(
                        enabled = busyCommunityId != communityId,
                        onClick = { joinCommunity(data) },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(if (busyCommunityId == communityId) "Joining…" else "Join community") }
                }
            }
        }
    }

    if (showEditCommunity && detail != null) {
        val current = detail!!
        val cid = current.optString("id")
        var editName by remember(cid) { mutableStateOf(current.optString("name")) }
        var editDescription by remember(cid) { mutableStateOf(current.optString("description")) }
        var editAvatar by remember(cid) { mutableStateOf<Uri?>(null) }
        var editingPhoto by remember { mutableStateOf<Uri?>(null) }
        val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            if (uri != null) editingPhoto = uri
        }
        FlopramSheet(
            title = "Edit community",
            subtitle = "Update the community name, description or photo.",
            onDismissRequest = { if (!moderationBusy) showEditCommunity = false }
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(58.dp).clip(RoundedCornerShape(16.dp)).background(FlopramPalette.surface),
                    contentAlignment = Alignment.Center
                ) {
                    val previewModel: Any? = editAvatar ?: current.optString("avatar").takeIf { it.isNotBlank() && it != "null" }?.let { absoluteMediaUrl(it) }
                    if (previewModel != null) {
                        AsyncImage(model = previewModel, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    } else {
                        Text(editName.take(1).uppercase().ifBlank { "C" }, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.width(12.dp))
                OutlinedButton(onClick = { photoPicker.launch("image/*") }, enabled = !moderationBusy, shape = FlopramPillShape) {
                    Text(if (editAvatar == null) "Change photo" else "Photo selected")
                }
            }
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = editName,
                onValueChange = { editName = it.take(60) },
                label = { Text("Community name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = editDescription,
                onValueChange = { editDescription = it.take(240) },
                label = { Text("Description") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth().imePadding(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = { showEditCommunity = false }, enabled = !moderationBusy, modifier = Modifier.weight(1f), shape = FlopramPillShape) {
                    Text("Cancel")
                }
                Button(
                    enabled = !moderationBusy && editName.trim().isNotBlank(),
                    onClick = {
                        scope.launch {
                            moderationBusy = true
                            error = null
                            try {
                                onUpdateCommunity(cid, editName.trim(), editDescription.trim(), editAvatar)
                                showEditCommunity = false
                                selected?.let { openCommunity(it) }
                                loadCommunities()
                                info = "Community updated."
                            } catch (e: Exception) {
                                error = e.message ?: "Community could not be updated."
                            } finally {
                                moderationBusy = false
                            }
                        }
                    },
                    modifier = Modifier.weight(1f),
                    shape = FlopramPillShape
                ) { Text(if (moderationBusy) "Saving…" else "Save") }
            }
        }
        editingPhoto?.let { uri ->
            ImageEditorDialog(
                sourceUri = uri,
                onCancel = { editingPhoto = null },
                onDone = { edited ->
                    editingPhoto = null
                    editAvatar = edited
                }
            )
        }
    }

    if (confirmDeleteCommunity && detail != null) {
        val current = detail!!
        FlopramDialog(
            title = "Delete “${current.optString("name", "community")}”?",
            message = "This removes the community for everyone. Linked groups stay intact.",
            onDismissRequest = { if (!moderationBusy) confirmDeleteCommunity = false },
            confirmLabel = if (moderationBusy) "Deleting…" else "Delete",
            destructive = true,
            confirmEnabled = !moderationBusy,
            onConfirm = {
                scope.launch {
                    moderationBusy = true
                    error = null
                    try {
                        onAction("community-delete", JSONObject().put("id", current.optString("id")))
                        confirmDeleteCommunity = false
                        selected = null
                        detail = null
                        loadCommunities()
                        info = "Community deleted."
                    } catch (e: Exception) {
                        error = e.message ?: "Community could not be deleted."
                        confirmDeleteCommunity = false
                    } finally {
                        moderationBusy = false
                    }
                }
            }
        )
    }

    if (showLinkGroupSheet && detail != null) {
        val current = detail!!
        val cid = current.optString("id")
        val linkedIds = jsonArrayToList(current.optJSONArray("groups"))
            .mapNotNull { it.optString("chatId").takeIf(String::isNotBlank) }
            .toSet()
        val availableGroups = chats.filter { it.isGroup && it.id !in linkedIds }
        FlopramSheet(
            title = "Link a group",
            subtitle = "Add one of your group conversations to ${current.optString("name")}.",
            onDismissRequest = { if (!moderationBusy) showLinkGroupSheet = false }
        ) {
            if (availableGroups.isEmpty()) {
                Text("All your groups are already linked, or you have no groups yet.", color = FlopramPalette.textSecondary, fontSize = 13.sp, modifier = Modifier.padding(vertical = 12.dp))
            } else {
                Column(Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState())) {
                    availableGroups.forEach { group ->
                        FlopramActionRow(
                            label = group.title,
                            icon = Icons.Filled.Groups,
                            enabled = !moderationBusy,
                            onClick = {
                                scope.launch {
                                    moderationBusy = true
                                    error = null
                                    try {
                                        onAction("community-group-add", JSONObject().put("id", cid).put("chatId", group.id))
                                        showLinkGroupSheet = false
                                        selected?.let { openCommunity(it) }
                                        info = "${group.title} linked."
                                    } catch (e: Exception) {
                                        error = e.message ?: "Could not link group."
                                    } finally {
                                        moderationBusy = false
                                    }
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    unlinkGroupTarget?.let { group ->
        val current = detail
        val chat = group.optJSONObject("chat")
        val chatId = group.optString("chatId").ifBlank { chat?.optString("id").orEmpty() }
        FlopramDialog(
            title = "Unlink group?",
            message = "Remove ${chat?.optString("name")?.ifBlank { "this group" } ?: "this group"} from the community? Messages in the group remain intact.",
            onDismissRequest = { if (!moderationBusy) unlinkGroupTarget = null },
            confirmLabel = if (moderationBusy) "Removing…" else "Unlink",
            destructive = true,
            confirmEnabled = !moderationBusy,
            onConfirm = {
                if (current == null || chatId.isBlank()) return@FlopramDialog
                scope.launch {
                    moderationBusy = true
                    error = null
                    try {
                        onAction("community-group-remove", JSONObject().put("id", current.optString("id")).put("chatId", chatId))
                        unlinkGroupTarget = null
                        selected?.let { openCommunity(it) }
                        info = "Group unlinked."
                    } catch (e: Exception) {
                        error = e.message ?: "Could not unlink group."
                        unlinkGroupTarget = null
                    } finally {
                        moderationBusy = false
                    }
                }
            }
        )
    }

    if (showAddMemberSheet && detail != null) {
        val current = detail!!
        val cid = current.optString("id")
        val existingIds = jsonArrayToList(current.optJSONArray("members"))
            .mapNotNull { it.optString("userId").ifBlank { it.optJSONObject("user")?.optString("id").orEmpty() }.takeIf(String::isNotBlank) }
            .toSet()
        val q = addUserQuery.trim()
        val candidateUsers = addableUsers.filter { user ->
            val uid = user.optString("id")
            uid.isNotBlank() && uid !in existingIds && (q.isBlank() || user.optString("username").contains(q, true))
        }
        FlopramSheet(
            title = "Add members",
            subtitle = "Select people to add to ${current.optString("name")}.",
            onDismissRequest = { if (!moderationBusy) showAddMemberSheet = false }
        ) {
            OutlinedTextField(
                value = addUserQuery,
                onValueChange = { addUserQuery = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("Search people…", color = FlopramPalette.textSecondary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                shape = RoundedCornerShape(18.dp)
            )
            if (addUsersLoading) LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 8.dp), color = FlopramPalette.accent)
            Column(Modifier.heightIn(max = 300.dp).verticalScroll(rememberScrollState())) {
                candidateUsers.forEach { user ->
                    val uid = user.optString("id")
                    val checked = uid in selectedNewMembers
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .clickable { selectedNewMembers = if (checked) selectedNewMembers - uid else selectedNewMembers + uid }
                            .padding(horizontal = 6.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramAvatar(user.optString("avatar").takeIf { it.isNotBlank() && it != "null" }, user.optString("username", "User"), 36.dp)
                        Spacer(Modifier.width(10.dp))
                        Text(user.optString("username", "Flopram user"), color = FlopramPalette.textPrimary, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        Checkbox(checked = checked, onCheckedChange = { on -> selectedNewMembers = if (on) selectedNewMembers + uid else selectedNewMembers - uid })
                    }
                }
                if (!addUsersLoading && candidateUsers.isEmpty()) {
                    Text("No eligible users found.", color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(12.dp))
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                Button(
                    enabled = !moderationBusy && selectedNewMembers.isNotEmpty(),
                    onClick = {
                        scope.launch {
                            moderationBusy = true
                            error = null
                            try {
                                onAction("community-member-add", JSONObject().put("id", cid).put("userIds", JSONArray(selectedNewMembers.toList())))
                                showAddMemberSheet = false
                                selected?.let { openCommunity(it) }
                                info = "Members added."
                            } catch (e: Exception) {
                                error = e.message ?: "Could not add members."
                            } finally {
                                moderationBusy = false
                            }
                        }
                    },
                    shape = FlopramPillShape
                ) { Text(if (moderationBusy) "Adding…" else "Add (${selectedNewMembers.size})") }
            }
        }
    }

    moderatedMember?.let { member ->
        val current = detail
        val user = member.optJSONObject("user")
        val memberUserId = member.optString("userId").ifBlank { user?.optString("id").orEmpty() }
        val memberName = user?.optString("username")?.ifBlank { "Member" } ?: "Member"
        val announcementMembers = jsonArrayToList(current?.optJSONObject("announcementChat")?.optJSONArray("members"))
        val canAnnounce = announcementMembers.any { it.optString("userId") == memberUserId && it.optString("role") == "admin" }
        FlopramSheet(
            title = memberName,
            subtitle = "Community moderation",
            onDismissRequest = { if (!moderationBusy) moderatedMember = null }
        ) {
            FlopramActionRow(
                label = if (canAnnounce) "Revoke announcement posting" else "Allow announcement posting",
                icon = Icons.Filled.Campaign,
                enabled = !moderationBusy,
                onClick = {
                    val cid = current?.optString("id").orEmpty()
                    if (cid.isBlank() || memberUserId.isBlank()) return@FlopramActionRow
                    scope.launch {
                        moderationBusy = true
                        error = null
                        try {
                            val actionName = if (canAnnounce) "community-announcement-revoke" else "community-announcement-grant"
                            onAction(actionName, JSONObject().put("id", cid).put("userId", memberUserId))
                            moderatedMember = null
                            selected?.let { openCommunity(it) }
                            info = if (canAnnounce) "Announcement posting revoked." else "Announcement posting granted."
                        } catch (e: Exception) {
                            error = e.message ?: "Could not update announcement rights."
                        } finally {
                            moderationBusy = false
                        }
                    }
                }
            )
            FlopramActionRow(
                label = "Remove from community",
                icon = Icons.Filled.PersonRemove,
                destructive = true,
                enabled = !moderationBusy,
                onClick = {
                    moderatedMember = null
                    confirmRemoveMember = member
                }
            )
        }
    }

    confirmRemoveMember?.let { member ->
        val current = detail
        val user = member.optJSONObject("user")
        val memberUserId = member.optString("userId").ifBlank { user?.optString("id").orEmpty() }
        val memberName = user?.optString("username")?.ifBlank { "this member" } ?: "this member"
        FlopramDialog(
            title = "Remove $memberName?",
            message = "They will be removed from the community.",
            onDismissRequest = { if (!moderationBusy) confirmRemoveMember = null },
            confirmLabel = if (moderationBusy) "Removing…" else "Remove",
            destructive = true,
            confirmEnabled = !moderationBusy,
            onConfirm = {
                val cid = current?.optString("id").orEmpty()
                if (cid.isBlank() || memberUserId.isBlank()) return@FlopramDialog
                scope.launch {
                    moderationBusy = true
                    error = null
                    try {
                        onAction("community-member-remove", JSONObject().put("id", cid).put("userId", memberUserId))
                        confirmRemoveMember = null
                        selected?.let { openCommunity(it) }
                        loadCommunities()
                        info = "$memberName removed."
                    } catch (e: Exception) {
                        error = e.message ?: "Could not remove member."
                        confirmRemoveMember = null
                    } finally {
                        moderationBusy = false
                    }
                }
            }
        )
    }

    if (showJoinByCode) {
        JoinGroupByCodeSheet(
            onJoined = { json ->
                showJoinByCode = false
                onGroupJoined(json.optString("id"))
            },
            onDismiss = { showJoinByCode = false }
        )
    }
    if (creating) {
        FlopramDialog(
            title = "Create community",
            onDismissRequest = { if (!createBusy) creating = false },
            confirmLabel = if (createBusy) "Creating…" else "Create",
            onConfirm = { createCommunity() },
            confirmEnabled = !createBusy && createName.trim().isNotBlank(),
            dismissLabel = "Cancel"
        ) {
            OutlinedTextField(
                value = createName,
                onValueChange = { createName = it.take(60) },
                label = { Text("Community name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = createDescription,
                onValueChange = { createDescription = it.take(240) },
                label = { Text("Description") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

private data class SettingsSectionItem(
    val title: String,
    val subtitle: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val tint: Color
)

@Composable
private fun SettingsMenuRow(item: SettingsSectionItem, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 76.dp)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(item.icon, contentDescription = null, tint = item.tint, modifier = Modifier.size(27.dp))
        Spacer(Modifier.width(18.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(item.title, color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Medium)
            Text(item.subtitle, color = FlopramPalette.textSecondary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = Color(0xFF697181), modifier = Modifier.size(22.dp))
    }
}

@Composable
private fun ProfileScreen(
    account: Account,
    activeSection: String?,
    onActiveSectionChange: (String?) -> Unit,
    statusGroups: List<NativeStatusGroup>,
    myChannels: List<NativeChannel>,
    onSignOut: () -> Unit,
    onAccountDeleted: () -> Unit = {},
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onUploadAvatar: suspend (Uri) -> Unit,
    onOpenGhostMode: () -> Unit,
    onOpenTab: (MainTab) -> Unit
) {
    var search by remember { mutableStateOf("") }
    var showPhoto by remember { mutableStateOf(false) }
    var showProfileEditor by remember { mutableStateOf(false) }
    val profileScope = rememberCoroutineScope()
    val context = LocalContext.current
    val profilePosts = statusGroups.firstOrNull { it.isMine }?.statuses?.size ?: 0
    val profileFollowers = myChannels.filter { it.isOwner }.sumOf { it.followerCount }
    val profileFollowing = myChannels.count { it.isFollowing && !it.isOwner }
    val sections = remember {
        listOf(
            SettingsSectionItem("Account", "Profile, name, phone", Icons.Filled.Person, Color(0xFF75D3FF)),
            SettingsSectionItem("Privacy & Security", "Visibility and locks", Icons.Filled.Shield, Color(0xFFC8A8FF)),
            SettingsSectionItem("Notifications", "Banners and sounds", Icons.Filled.Notifications, Color(0xFFFFD64A)),
            SettingsSectionItem("Appearance", "Theme and style", Icons.Filled.Palette, Color(0xFFFF9BCB)),
            SettingsSectionItem("Data & Storage", "Usage and space", Icons.Filled.Storage, Color(0xFF55DCEB)),
            SettingsSectionItem("Calls", "Ringtone and IP", Icons.Filled.Call, Color(0xFF6BE2B9)),
            SettingsSectionItem("AI", "Smart replies, translate", Icons.Filled.AutoAwesome, Color(0xFF75D3FF)),
            SettingsSectionItem("Payments", "Balance and history", Icons.Filled.CreditCard, Color(0xFFFFD64A)),
            SettingsSectionItem("Advanced & Diagnostics", "Labs and build details", Icons.Filled.DeveloperMode, Color(0xFFC8A8FF)),
            SettingsSectionItem("Help & Support", "Help and feedback", Icons.Filled.HelpOutline, Color(0xFFB9C3D1)),
            SettingsSectionItem("Subscription", "Plan and usage", Icons.Filled.WorkspacePremium, Color(0xFFFFD64A)),
            SettingsSectionItem("Business", "Profile, orders, activity", Icons.Filled.Storefront, Color(0xFF38BDF8)),
            SettingsSectionItem("Activity", "Orders and bookings", Icons.Filled.History, Color(0xFF6BE2B9)),
            SettingsSectionItem("Bookings", "Your bookings", Icons.Filled.Event, Color(0xFFC8A8FF)),
            SettingsSectionItem("Starred messages", "Starred in chats", Icons.Filled.Star, Color(0xFFF59E0B)),
            SettingsSectionItem("Language", "English", Icons.Filled.Language, Color(0xFF75D3FF)),
            SettingsSectionItem("Invite a friend", "Share Flopram", Icons.Filled.PersonAdd, Color(0xFF55DCEB))
        )
    }
    val filtered = remember(search, sections) {
        val normalized = search.trim()
        if (normalized.isBlank()) sections
        else sections.filter {
            it.title.contains(normalized, ignoreCase = true) ||
                it.subtitle.contains(normalized, ignoreCase = true)
        }
    }
    val cacheBytes = remember(context) {
        runCatching {
            context.cacheDir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
        }.getOrDefault(0L)
    }
    val cacheUsage = when {
        cacheBytes < 1024L -> cacheBytes.toString() + " B"
        cacheBytes < 1024L * 1024L -> String.format("%.1f KB", cacheBytes / 1024.0)
        else -> String.format("%.1f MB", cacheBytes / (1024.0 * 1024.0))
    }

    if (activeSection == null) {
        Column(Modifier.fillMaxSize()) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp),
                singleLine = true,
                shape = FlopramFieldShape,
                placeholder = { Text("Search settings...", color = Color(0xFF737987), fontSize = 16.sp) },
                leadingIcon = {
                    Icon(Icons.Filled.Search, contentDescription = null, tint = Color(0xFF737987))
                },
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = FlopramPalette.textPrimary,
                    unfocusedTextColor = FlopramPalette.textPrimary,
                    focusedContainerColor = Color(0xFF171C2B),
                    unfocusedContainerColor = Color(0xFF171C2B),
                    focusedBorderColor = Color(0xFF303647),
                    unfocusedBorderColor = Color(0xFF252C3A),
                    cursorColor = FlopramPalette.accent
                )
            )
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth().padding(horizontal = 18.dp),
                contentPadding = PaddingValues(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(0.dp)
            ) {
                if (search.isBlank()) {
                    item {
                        FlopramSectionLabel(
                            "Personal",
                            Modifier.padding(start = 4.dp, top = 4.dp, bottom = 8.dp)
                        )
                        Row(
                            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            YouShortcutTile("Saved", Icons.Filled.Bookmark, Color(0xFFF59E0B)) {
                                onOpenTab(MainTab.SAVED)
                            }
                            YouShortcutTile("Orders", Icons.Filled.ReceiptLong, Color(0xFF38BDF8)) {
                                onOpenTab(MainTab.ORDERS)
                            }
                            YouShortcutTile("Folders", Icons.Filled.Folder, Color(0xFF8B5CF6)) {
                                onOpenTab(MainTab.FOLDERS)
                            }
                            YouShortcutTile("Files", Icons.Filled.FolderOpen, Color(0xFF22D3EE)) {
                                onOpenTab(MainTab.FILES)
                            }
                            YouShortcutTile("Payments", Icons.Filled.Wallet, Color(0xFF34D399)) {
                                onOpenTab(MainTab.PAYMENTS)
                            }
                            YouShortcutTile("Ghost", Icons.Filled.VisibilityOff, Color(0xFF9CA3AF)) {
                                onOpenGhostMode()
                            }
                        }
                        FlopramSectionLabel(
                            "Settings",
                            Modifier.padding(start = 4.dp, top = 18.dp, bottom = 8.dp)
                        )
                    }
                }
                if (filtered.isNotEmpty()) {
                    item {
                        Column(
                            Modifier.fillMaxWidth()
                                .clip(RoundedCornerShape(18.dp))
                                .background(Color(0x33101827))
                                .border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(18.dp))
                        ) {
                            filtered.forEachIndexed { index, item ->
                                SettingsMenuRow(item) {
                                    when (item.title) {
                                        "Payments" -> onOpenTab(MainTab.PAYMENTS)
                                        "Starred messages" -> onOpenTab(MainTab.SAVED)
                                        else -> onActiveSectionChange(item.title)
                                    }
                                }
                                if (index != filtered.lastIndex) {
                                    HorizontalDivider(color = Color(0x1FFFFFFF), thickness = 1.dp)
                                }
                            }
                        }
                    }
                } else {
                    item {
                        Text(
                            "No settings match “" + search.trim() + "”.",
                            color = FlopramPalette.textSecondary,
                            fontSize = 13.sp,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center
                        )
                    }
                }
                item {
                    Spacer(Modifier.height(18.dp))
                    NativeUpdateCard()
                    Spacer(Modifier.height(18.dp))
                    FlopramSecondaryButton(
                        text = "Sign out",
                        onClick = onSignOut,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        "Flopram",
                        color = Color(0xFF606B7C),
                        fontSize = 11.sp,
                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center
                    )
                }
            }
        }
    } else if (activeSection == "Advanced & Diagnostics") {
        AdvancedDiagnosticsScreen(
            onBack = { onActiveSectionChange(null) },
            onOpenGhostMode = onOpenGhostMode
        )
    } else if (activeSection != "Notifications") {
        SettingsDetailScreen(
            section = activeSection!!,
            account = account,
            cacheUsage = cacheUsage,
            profilePosts = profilePosts,
            profileFollowers = profileFollowers,
            profileFollowing = profileFollowing,
            onEditProfile = { showProfileEditor = true },
            onViewPhoto = { showPhoto = true },
            onBack = { onActiveSectionChange(null) },
            onUpdatePrivacy = onUpdatePrivacy,
            onSettingsAction = onSettingsAction,
            onUploadAvatar = onUploadAvatar,
            onOpenTab = onOpenTab,
            onSelectSection = { onActiveSectionChange(it) },
            onAccountDeleted = onAccountDeleted
        )
    }

    if (activeSection == "Notifications") {
        NotificationSettingsDialog(onDismiss = { onActiveSectionChange(null) })
    }
    if (showPhoto && !account.avatar.isNullOrBlank()) {
        ProfilePhotoViewer(avatarUrl = account.avatar!!, name = account.username, onDismiss = { showPhoto = false })
    }
    if (showProfileEditor) {
        ProfileEditorSheet(
            account = account,
            onUploadAvatar = onUploadAvatar,
            onSaved = { newName, newStatus ->
                showProfileEditor = false
                profileScope.launch {
                    runCatching {
                        onSettingsAction("profile", JSONObject()
                            .put("username", newName)
                            .put("customStatus", newStatus ?: JSONObject.NULL))
                    }
                }
            },
            onOpenPrivacySettings = { onActiveSectionChange("Privacy & Security") },
            onDismiss = { showProfileEditor = false }
        )
    }
}

@Composable
private fun YouShortcutTile(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tint: Color,
    onClick: () -> Unit
) {
    Column(
        Modifier
            .width(82.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(Color(0x33101827))
            .border(1.dp, Color(0x1AFFFFFF), RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp)
    ) {
        FlopramIconTile(icon, tint = tint, size = 38.dp)
        Text(
            label,
            color = FlopramPalette.textPrimary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun AdvancedDiagnosticsScreen(
    onBack: () -> Unit,
    onOpenGhostMode: () -> Unit
) {
    val context = LocalContext.current
    Column(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text("LABS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
            }
            item {
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface)
                        .clickable(onClick = onOpenGhostMode)
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        Modifier.size(42.dp).clip(CircleShape).background(Color(0x3325C7D9)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Filled.VisibilityOff, contentDescription = null, tint = FlopramPalette.accent)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text("Ghost Mode", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "Mask participant names with server-generated aliases for a limited time.",
                            color = FlopramPalette.textSecondary,
                            fontSize = 11.sp
                        )
                    }
                    Icon(Icons.Filled.ChevronRight, contentDescription = "Open Ghost Mode", tint = FlopramPalette.textSecondary)
                }
            }
            item {
                Text(
                    "Ghost Mode is an experimental Labs feature. The server still authenticates accounts, stores messages and can reveal identities. It is not end-to-end encryption and does not guarantee anonymity.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp,
                    lineHeight = 16.sp
                )
            }
            item {
                SettingsInfoCard(
                    "More Labs",
                    "Rewards, Honeypot CTF, My Insights, Integrity Chain and Hyper-Locale are available on the Flopram web client and are not in this native build yet. The Honeypot API mount ships in the 4.4.5 server change (pending deploy); native screens for these Labs follow in a later update."
                )
            }
            item {
                Text("DIAGNOSTICS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
            }
            item {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    DiagnosticRow("App version", BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")")
                    DiagnosticRow("Package", context.packageName)
                    DiagnosticRow("API", BuildConfig.API_BASE_URL)
                    DiagnosticRow("Update channel", "Staging, signed")
                }
            }
        }
    }
}

@Composable
private fun DiagnosticRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.weight(1f))
        Text(
            value,
            color = FlopramPalette.textPrimary,
            fontSize = 11.sp,
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
            modifier = Modifier.padding(start = 12.dp)
        )
    }
}

@Composable
private fun SettingsDetailScreen(
    section: String,
    account: Account,
    cacheUsage: String,
    profilePosts: Int,
    profileFollowers: Int,
    profileFollowing: Int,
    onEditProfile: () -> Unit,
    onViewPhoto: () -> Unit,
    onBack: () -> Unit,
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onUploadAvatar: suspend (Uri) -> Unit,
    onOpenTab: (MainTab) -> Unit = {},
    onSelectSection: (String) -> Unit = {},
    onAccountDeleted: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val serviceConnected by NotificationServiceStatus.connected.collectAsState()
    val serviceRunning by NotificationServiceStatus.running.collectAsState()
    var accountStatusDraft by remember(account.id) { mutableStateOf(account.customStatus.orEmpty()) }
    var accountPhoneDraft by remember(account.id) { mutableStateOf(account.phone.orEmpty()) }
    var securityNotifications by remember(account.id) { mutableStateOf(account.securityNotifications) }
    var twoFactorEnabled by remember(account.id) { mutableStateOf(account.twoFactorEnabled) }
    var twoFactorPin by remember(account.id) { mutableStateOf("") }
    var twoFactorRecoveryEmail by remember(account.id) { mutableStateOf(account.recoveryEmail.orEmpty()) }
    var accountMessage by remember { mutableStateOf<String?>(null) }
    var accountBusy by remember { mutableStateOf(false) }
    // 4.4.5 — state for the new settings branches (Delete Account, Report a
    // problem, Invite, Activity, Payments, Business).
    var showDeleteAccount by remember { mutableStateOf(false) }
    var feedbackDraft by remember { mutableStateOf("") }
    var feedbackMessage by remember { mutableStateOf<String?>(null) }
    var inviteCode by remember { mutableStateOf<String?>(null) }
    var inviteBusy by remember { mutableStateOf(false) }
    var inviteError by remember { mutableStateOf<String?>(null) }
    var activityInfo by remember { mutableStateOf<JSONObject?>(null) }
    var activityBusy by remember { mutableStateOf(false) }
    var activityError by remember { mutableStateOf<String?>(null) }
    var paymentsInfo by remember { mutableStateOf<JSONObject?>(null) }
    var paymentsBusy by remember { mutableStateOf(false) }
    var paymentsError by remember { mutableStateOf<String?>(null) }
    var businessProfile by remember { mutableStateOf<JSONObject?>(null) }
    var businessBusy by remember { mutableStateOf(false) }
    var businessError by remember { mutableStateOf<String?>(null) }
    var businessLoaded by remember { mutableStateOf(false) }
    var businessNameDraft by remember { mutableStateOf("") }
    var businessCategoryDraft by remember { mutableStateOf("") }
    var businessAddressDraft by remember { mutableStateOf("") }
    var businessWebsiteDraft by remember { mutableStateOf("") }
    var businessDescriptionDraft by remember { mutableStateOf("") }
    var storageInfo by remember(account.id) { mutableStateOf<JSONObject?>(null) }
    var storageBusy by remember { mutableStateOf(false) }
    var storageError by remember { mutableStateOf<String?>(null) }
    var subscriptionInfo by remember(account.id) { mutableStateOf<JSONObject?>(null) }
    var subscriptionBusy by remember { mutableStateOf(false) }
    var subscriptionUpdating by remember { mutableStateOf(false) }
    var subscriptionError by remember { mutableStateOf<String?>(null) }
    var callNotifications by remember(context) { mutableStateOf(NotificationPreferences.callsEnabled(context)) }
    var callRingtone by remember(context) { mutableStateOf(NotificationPreferences.ringtoneEnabled(context)) }
    var callVibration by remember(context) { mutableStateOf(NotificationPreferences.vibrationEnabled(context)) }
    var linkPreviewsDisabled by remember(account.id) { mutableStateOf(account.linkPreviewsDisabled) }
    var avatarEditorUri by remember { mutableStateOf<Uri?>(null) }
    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) avatarEditorUri = picked
    }

    LaunchedEffect(section, account.id) {
        if (section == "Data & Storage" || section == "Subscription") {
            storageBusy = true
            storageError = null
            try {
                storageInfo = onSettingsAction("storage", JSONObject())
            } catch (e: Exception) {
                storageError = e.message ?: "Storage usage could not be loaded."
            } finally {
                storageBusy = false
            }
        }
        if (section == "Subscription") {
            subscriptionBusy = true
            subscriptionError = null
            try {
                subscriptionInfo = onSettingsAction("subscription", JSONObject())
            } catch (e: Exception) {
                subscriptionError = e.message ?: "Subscription could not be loaded."
            } finally {
                subscriptionBusy = false
            }
        }
        if (section == "Payments") {
            paymentsBusy = true
            paymentsError = null
            try {
                paymentsInfo = onSettingsAction("payments", JSONObject())
            } catch (e: Exception) {
                paymentsError = e.message ?: "Payments could not be loaded."
            } finally {
                paymentsBusy = false
            }
        }
        if (section == "Invite a friend") {
            inviteBusy = true
            inviteError = null
            try {
                inviteCode = onSettingsAction("invite-code", JSONObject())
                    .optString("referralCode").takeIf { it.isNotBlank() }
            } catch (e: Exception) {
                inviteError = e.message ?: "Invite code could not be loaded."
            } finally {
                inviteBusy = false
            }
        }
        if (section == "Activity") {
            activityBusy = true
            activityError = null
            try {
                activityInfo = onSettingsAction("activity", JSONObject())
            } catch (e: Exception) {
                activityError = e.message ?: "Activity could not be loaded."
            } finally {
                activityBusy = false
            }
        }
        if (section == "Business") {
            businessBusy = true
            businessError = null
            try {
                // 404 (no profile yet) is a normal empty form, not an error.
                businessProfile = runCatching {
                    onSettingsAction("business-profile-own", JSONObject())
                }.getOrNull()
                businessProfile?.let { profile ->
                    businessNameDraft = profile.optString("businessName")
                    businessCategoryDraft = profile.optString("category")
                    businessAddressDraft = profile.optString("address")
                    businessWebsiteDraft = profile.optString("website")
                    businessDescriptionDraft = profile.optString("description")
                }
                businessLoaded = true
            } catch (e: Exception) {
                businessError = e.message ?: "Business profile could not be loaded."
            } finally {
                businessBusy = false
            }
        }
    }

    Column(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            when (section) {
                "Privacy & Security" -> {
                    item {
                        PrivacySecuritySettingsContent(
                            account = account,
                            onUpdatePrivacy = onUpdatePrivacy,
                            onSettingsAction = onSettingsAction
                        )
                    }
                }
                "Account" -> {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                                .background(FlopramPalette.surface).padding(20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            StatusAvatar(account.avatar, account.username, viewed = true, size = 88)
                            Spacer(Modifier.height(12.dp))
                            Text(account.username, color = FlopramPalette.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                            Text(account.email, color = FlopramPalette.textSecondary, fontSize = 14.sp)
                            Text(account.phone ?: "No phone number added", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            TextButton(onClick = onEditProfile) { Text("Edit profile", color = FlopramPalette.accent) }
                            TextButton(onClick = onViewPhoto, enabled = !account.avatar.isNullOrBlank()) { Text("View photo", color = FlopramPalette.accent) }
                            Spacer(Modifier.height(10.dp))
                            FlopramSecondaryButton(
                                text = if (accountBusy) "Uploading…" else "Change profile photo",
                                icon = Icons.Filled.Edit,
                                onClick = { avatarPicker.launch("image/*") },
                                enabled = !accountBusy
                            )
                        }
                    }
                    item {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            listOf("Posts" to profilePosts, "Followers" to profileFollowers, "Following" to profileFollowing).forEach { (label, count) ->
                                Column(
                                    Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                                        .background(FlopramPalette.surface).padding(vertical = 10.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Text(count.toString(), color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    Text(label, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                                }
                            }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Custom status", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            OutlinedTextField(
                                value = accountStatusDraft,
                                onValueChange = { if (it.length <= 100) accountStatusDraft = it },
                                modifier = Modifier.fillMaxWidth(),
                                shape = FlopramFieldShape,
                                label = { Text("What's happening?") },
                                supportingText = { Text("${accountStatusDraft.length}/100") },
                                singleLine = true
                            )
                            FlopramPrimaryButton(
                                text = "Save status",
                                enabled = !accountBusy,
                                onClick = {
                                    scope.launch {
                                        accountBusy = true
                                        try {
                                            onSettingsAction("profile", JSONObject().put("customStatus", accountStatusDraft.trim().ifBlank { JSONObject.NULL }))
                                            accountMessage = "Status updated."
                                        } catch (e: Exception) {
                                            accountMessage = e.message ?: "Status could not be saved."
                                        } finally { accountBusy = false }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    item {
                        SettingsSwitchRow(
                            "Security notifications",
                            "Alert when a security setting changes",
                            securityNotifications
                        ) { enabled ->
                            val previous = securityNotifications
                            securityNotifications = enabled
                            scope.launch {
                                accountBusy = true
                                try {
                                    onSettingsAction("security-notifications", JSONObject().put("enabled", enabled))
                                    accountMessage = "Security notifications updated."
                                } catch (e: Exception) {
                                    securityNotifications = previous
                                    accountMessage = e.message ?: "Security notifications could not be updated."
                                } finally { accountBusy = false }
                            }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Two-step verification", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            if (twoFactorEnabled) {
                                Text("Enabled", color = FlopramPalette.success, fontSize = 13.sp)
                                FlopramSecondaryButton(
                                    text = "Disable two-step verification",
                                    enabled = !accountBusy,
                                    onClick = {
                                        scope.launch {
                                            accountBusy = true
                                            try {
                                                onSettingsAction("two-factor", JSONObject().put("enabled", false))
                                                twoFactorEnabled = false
                                                twoFactorPin = ""
                                                accountMessage = "Two-step verification disabled."
                                            } catch (e: Exception) {
                                                accountMessage = e.message ?: "Could not disable two-step verification."
                                            } finally { accountBusy = false }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            } else {
                                Text("Add a six-digit PIN and an optional recovery email.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                OutlinedTextField(
                                    value = twoFactorPin,
                                    onValueChange = { value -> twoFactorPin = value.filter(Char::isDigit).take(6) },
                                    label = { Text("Six-digit PIN") },
                                    shape = FlopramFieldShape,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = twoFactorRecoveryEmail,
                                    onValueChange = { twoFactorRecoveryEmail = it.take(254) },
                                    label = { Text("Recovery email (optional)") },
                                    shape = FlopramFieldShape,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                FlopramPrimaryButton(
                                    text = "Enable two-step verification",
                                    enabled = !accountBusy && twoFactorPin.length == 6,
                                    onClick = {
                                        scope.launch {
                                            accountBusy = true
                                            try {
                                                onSettingsAction(
                                                    "two-factor",
                                                    JSONObject().put("enabled", true)
                                                        .put("pin", twoFactorPin)
                                                        .put("recoveryEmail", twoFactorRecoveryEmail.trim())
                                                )
                                                twoFactorEnabled = true
                                                twoFactorPin = ""
                                                accountMessage = "Two-step verification enabled."
                                            } catch (e: Exception) {
                                                accountMessage = e.message ?: "Could not enable two-step verification."
                                            } finally { accountBusy = false }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Phone number", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text(account.phone ?: "No phone number added", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            OutlinedTextField(
                                value = accountPhoneDraft,
                                onValueChange = { accountPhoneDraft = it.take(32) },
                                label = { Text("New phone number") },
                                shape = FlopramFieldShape,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            FlopramPrimaryButton(
                                text = "Save phone number",
                                enabled = !accountBusy && accountPhoneDraft.isNotBlank() && accountPhoneDraft != account.phone,
                                onClick = {
                                    scope.launch {
                                        accountBusy = true
                                        try {
                                            onSettingsAction("change-number", JSONObject().put("phone", accountPhoneDraft.trim()))
                                            accountMessage = "Phone number updated."
                                        } catch (e: Exception) {
                                            accountMessage = e.message ?: "Phone number could not be updated."
                                        } finally { accountBusy = false }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text("Request account information", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text("Create a JSON report of your account details and activity counts.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            FlopramSecondaryButton(
                                text = "Create account report",
                                enabled = !accountBusy,
                                onClick = {
                                    scope.launch {
                                        accountBusy = true
                                        try {
                                            val report = onSettingsAction("request-info", JSONObject())
                                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                                type = "application/json"
                                                putExtra(Intent.EXTRA_SUBJECT, "Flopram account information")
                                                putExtra(Intent.EXTRA_TEXT, report.toString(2))
                                            }
                                            context.startActivity(Intent.createChooser(shareIntent, "Share account report"))
                                            accountMessage = "Account report is ready to share."
                                        } catch (e: Exception) {
                                            accountMessage = e.message ?: "Account report could not be created."
                                        } finally { accountBusy = false }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Delete account", color = FlopramPalette.danger, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "This permanently deletes your account, your messages, your statuses and your group memberships. This cannot be undone.",
                                color = FlopramPalette.textSecondary,
                                fontSize = 12.sp
                            )
                            FlopramPrimaryButton(
                                text = "Delete my account",
                                destructive = true,
                                onClick = { showDeleteAccount = true },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    item {
                        SettingsValueRow("Account ID", account.id)
                        SettingsValueRow("Country", account.country ?: "Not set")
                        SettingsValueRow("Birthday", account.birthday ?: "Not set")
                    }
                    if (accountMessage != null) {
                        item {
                            Text(accountMessage.orEmpty(), color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        }
                    }
                }
                "Appearance" -> item {
                    var selectedAccent by remember { mutableStateOf(NativeAppearancePreferences.selectedAccent(context)) }
                    var selectedThemeMode by remember { mutableStateOf(NativeThemePreferences.selectedMode(context)) }
                    var selectedLauncherIcon by remember { mutableStateOf(NativeLauncherIconPreferences.selected(context)) }
                    var launcherIconError by remember { mutableStateOf<String?>(null) }
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                            .background(FlopramPalette.surface).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("Chat theme colour", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text("Choose an accent used by Flopram controls and highlights on this device.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        NativeAppearancePreferences.accents.chunked(5).forEach { row ->
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceAround
                            ) {
                                row.forEach { (name, hex) ->
                                    val color = Color(android.graphics.Color.parseColor(hex))
                                    Column(
                                        Modifier.weight(1f).clickable {
                                            selectedAccent = hex
                                            NativeAppearancePreferences.setAccent(context, hex)
                                        }.padding(vertical = 5.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally
                                    ) {
                                        Box(
                                            Modifier.size(38.dp).clip(CircleShape)
                                                .background(color)
                                                .then(
                                                    if (selectedAccent.equals(hex, true)) {
                                                        Modifier.border(2.dp, Color.White, CircleShape)
                                                    } else Modifier
                                                ),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (selectedAccent.equals(hex, true)) {
                                                Icon(Icons.Filled.Check, contentDescription = "Selected", tint = Color.White, modifier = Modifier.size(20.dp))
                                            }
                                        }
                                        Spacer(Modifier.height(5.dp))
                                        Text(name, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                                    }
                                }
                            }
                        }
                        Text("Accent colour is saved on this device.", color = FlopramPalette.textSecondary, fontSize = 11.sp)

                        HorizontalDivider(color = FlopramPalette.divider)
                        Text("App icon and name", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Text("Choose a Flopram-branded launcher style. Android may take a moment to refresh the home-screen icon.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        NativeLauncherIconPreferences.choices.forEach { choice ->
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                                    .background(if (selectedLauncherIcon == choice.id) Color(0x332F7BFF) else Color(0x22101827))
                                    .clickable {
                                        runCatching { NativeLauncherIconPreferences.select(context, choice.id) }
                                            .onSuccess { selectedLauncherIcon = choice.id; launcherIconError = null }
                                            .onFailure { launcherIconError = it.message ?: "Android could not apply this app icon." }
                                    }.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(Color(0xFF071426)), contentAlignment = Alignment.Center) {
                                    Image(
                                        painter = painterResource(R.drawable.flopram_logo),
                                        contentDescription = "Flopram logo",
                                        modifier = Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)),
                                        colorFilter = androidx.compose.ui.graphics.ColorFilter.tint(
                                            when (choice.id) {
                                                "minimal" -> Color(0xFFC084FC)
                                                "night" -> Color(0xFFFB923C)
                                                else -> Color(0xFF60A5FA)
                                            }
                                        )
                                    )
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(choice.label, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(choice.description, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                                }
                                RadioButton(selected = selectedLauncherIcon == choice.id, onClick = {
                                    runCatching { NativeLauncherIconPreferences.select(context, choice.id) }
                                        .onSuccess { selectedLauncherIcon = choice.id; launcherIconError = null }
                                        .onFailure { launcherIconError = it.message ?: "Android could not apply this app icon." }
                                })
                            }
                        }
                        launcherIconError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
                    }
                    // 4.4.6 Phase 4 — real theme switch. Lands together
                    // with the NativeExperience.kt palette patch: without it
                    // the picker only re-themes the Phase 4 screens
                    // (Explore / Cart / Bookings / Language).
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                            .background(FlopramPalette.surface).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        ThemeModePicker(
                            palette = phase4PaletteFor(context),
                            selectedMode = selectedThemeMode,
                            onSelect = { mode ->
                                selectedThemeMode = mode
                                NativeThemePreferences.setMode(context, mode)
                                FlopramPalette.applyTheme(NativeThemePreferences.isLightMode(context, mode))
                            }
                        )
                    }
                    SettingsInfoCard(
                        "Language",
                        "The native interface is currently available in English. Additional language packs have not yet been ported."
                    )
                }
                "Data & Storage" -> {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Media storage", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                if (storageBusy) {
                                    CircularProgressIndicator(Modifier.size(16.dp), color = FlopramPalette.accent, strokeWidth = 2.dp)
                                }
                            }
                            val usedBytes = storageInfo?.optLong("used", 0L)?.coerceAtLeast(0L) ?: 0L
                            val limitValue = storageInfo?.opt("limit")
                            val limitBytes = if (limitValue == null || limitValue == JSONObject.NULL) null else storageInfo?.optLong("limit")?.takeIf { it > 0L }
                            fun formatBytes(bytes: Long): String = when {
                                bytes < 1024L -> "$bytes B"
                                bytes < 1024L * 1024L -> String.format(java.util.Locale.getDefault(), "%.1f KB", bytes / 1024.0)
                                bytes < 1024L * 1024L * 1024L -> String.format(java.util.Locale.getDefault(), "%.1f MB", bytes / (1024.0 * 1024.0))
                                else -> String.format(java.util.Locale.getDefault(), "%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0))
                            }
                            if (storageInfo == null && storageBusy) {
                                LinearProgressIndicator(Modifier.fillMaxWidth())
                            } else if (storageInfo != null) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        if (limitBytes != null) formatBytes(usedBytes) + " of " + formatBytes(limitBytes) else formatBytes(usedBytes) + " used",
                                        color = FlopramPalette.textPrimary,
                                        fontSize = 14.sp,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Text(storageInfo?.optString("tier", "free")?.replaceFirstChar { it.uppercase() }.orEmpty(),
                                        color = FlopramPalette.textSecondary, fontSize = 11.sp)
                                }
                                if (limitBytes != null) {
                                    val progress = (usedBytes.toDouble() / limitBytes.toDouble()).toFloat().coerceIn(0f, 1f)
                                    LinearProgressIndicator(
                                        progress = progress,
                                        modifier = Modifier.fillMaxWidth().height(7.dp).clip(CircleShape),
                                        color = FlopramPalette.primary,
                                        trackColor = Color(0xFF273449)
                                    )
                                    Text("${(progress * 100).toInt()}% of plan storage used", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                                } else {
                                    Text("Your current plan has no fixed media-storage limit.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                                }
                            } else {
                                Text("Storage usage is unavailable.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                            storageError?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
                        }
                    }
                    item {
                        SettingsSwitchRow(
                            "Link previews",
                            "Allow rich previews and remote page content in messages",
                            !linkPreviewsDisabled
                        ) { enabled ->
                            val previous = linkPreviewsDisabled
                            linkPreviewsDisabled = !enabled
                            scope.launch {
                                try {
                                    onSettingsAction("profile", JSONObject().put("linkPreviewsDisabled", !enabled))
                                } catch (e: Exception) {
                                    linkPreviewsDisabled = previous
                                    storageError = e.message ?: "Link preview preference could not be saved."
                                }
                            }
                        }
                    }
                    item { SettingsValueRow("Device cache", cacheUsage) }
                    item {
                        SettingsInfoCard(
                            "Downloads and media",
                            "Photos, videos and files stored by Flopram count toward your account media quota. Clearing Android's app cache is separate from deleting your account media."
                        )
                    }
                }
                "Calls" -> {
                    item {
                        SettingsInfoCard(
                            "Call privacy",
                            "Protect IP in calls is saved to your Flopram account. Relay protection still depends on a configured TURN service."
                        )
                    }
                    item {
                        SettingsSwitchRow(
                            "Receive calls",
                            "Off silently declines incoming calls",
                            callNotifications
                        ) { enabled ->
                            callNotifications = enabled
                            NotificationPreferences.setCallsEnabled(context, enabled)
                        }
                    }
                    item {
                        SettingsSwitchRow(
                            "Ringtone",
                            "Play the system ringtone while the incoming-call screen is open",
                            callRingtone
                        ) { enabled ->
                            callRingtone = enabled
                            NotificationPreferences.setRingtoneEnabled(context, enabled)
                        }
                    }
                    item {
                        SettingsSwitchRow(
                            "Vibration",
                            "Vibrate while the incoming-call screen is open",
                            callVibration
                        ) { enabled ->
                            callVibration = enabled
                            NotificationPreferences.setVibrationEnabled(context, enabled)
                        }
                    }
                    item {
                        FlopramSecondaryButton(
                            text = "Test ringtone",
                            icon = Icons.Filled.MusicNote,
                            onClick = { NativeCallRingtonePreview.play(context) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    item {
                        SettingsInfoCard(
                            "Background call alerts",
                            "When Flopram is closed, sound and vibration for incoming-call notifications follow Android Settings → Apps → Flopram → Notifications → Incoming calls."
                        )
                    }
                    item {
                        var protectIp by remember(account.id) { mutableStateOf(account.protectIpInCalls) }
                        SettingsSwitchRow(
                            "Protect IP in calls",
                            "Use the account privacy preference for supported calls",
                            protectIp
                        ) {
                            protectIp = it
                            onUpdatePrivacy(JSONObject().put("protectIpInCalls", it))
                        }
                    }
                    item {
                        Text(
                            when {
                                serviceConnected -> "Realtime connection: Connected"
                                serviceRunning -> "Realtime connection: Reconnecting"
                                else -> "Realtime connection: Stopped"
                            },
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                }
                "AI" -> {
                    item {
                        SettingsInfoCard(
                            "Smart replies",
                            "Short reply ideas under new messages. (On)"
                        )
                    }
                    item {
                        SettingsInfoCard(
                            "Summaries & drafts",
                            "Catch up or answer from the AI tab. (On) Summaries use the AI chat endpoint; if server AI is not configured, the on-device assistant answers instead."
                        )
                    }
                    item {
                        FlopramPrimaryButton(
                            text = "Open AI tools",
                            onClick = { onOpenTab(MainTab.AI) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
                "Payments" -> {
                    item {
                        if (paymentsBusy) {
                            LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
                        } else if (paymentsInfo != null) {
                            val balance = paymentsInfo!!.optJSONObject("balance")
                            val balanceText = balance?.let {
                                when {
                                    it.has("balance") -> it.opt("balance").toString()
                                    it.has("amount") -> it.opt("amount").toString()
                                    else -> null
                                }
                            }
                            val itemCount = paymentsInfo!!.optJSONArray("items")?.length() ?: 0
                            Column(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                    .background(FlopramPalette.surface).padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text("Balance", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                Text(balanceText ?: "Unavailable", color = FlopramPalette.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                                Text("$itemCount payment(s) on record", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                        } else if (paymentsError != null) {
                            Text(paymentsError.orEmpty(), color = Color(0xFFFF9C9C), fontSize = 12.sp)
                        }
                    }
                    item {
                        FlopramPrimaryButton(
                            text = "Open Payments hub",
                            onClick = { onOpenTab(MainTab.PAYMENTS) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    item {
                        SettingsInfoCard(
                            "Top-up and sending",
                            "Topping up your balance and sending payments are not available in this native build yet."
                        )
                    }
                }
                "Help & Support" -> {
                    item {
                        SettingsInfoCard("Help centre", "Visit help.flopram.com for support information.")
                    }
                    item {
                        FlopramActionRow(
                            "Frequently asked questions",
                            Icons.Filled.Quiz,
                            {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://help.flopram.com"))
                                runCatching { context.startActivity(intent) }
                            },
                            supporting = "Answers on help.flopram.com"
                        )
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Report a problem", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text("Tell us what went wrong. Your report goes to the Flopram team.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            OutlinedTextField(
                                value = feedbackDraft,
                                onValueChange = { if (it.length <= 1000) feedbackDraft = it },
                                modifier = Modifier.fillMaxWidth(),
                                shape = FlopramFieldShape,
                                placeholder = { Text("Describe the problem…") },
                                minLines = 3,
                                maxLines = 6
                            )
                            FlopramPrimaryButton(
                                text = "Send report",
                                enabled = feedbackDraft.isNotBlank() && !accountBusy,
                                onClick = {
                                    scope.launch {
                                        accountBusy = true
                                        try {
                                            onSettingsAction("feedback", JSONObject().put("message", feedbackDraft.trim()))
                                            feedbackDraft = ""
                                            feedbackMessage = "Thanks — your report was sent."
                                        } catch (e: Exception) {
                                            feedbackMessage = e.message ?: "Report could not be sent."
                                        } finally { accountBusy = false }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                            feedbackMessage?.let { Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp) }
                        }
                    }
                    item {
                        FlopramPrimaryButton(
                            text = "Open help centre",
                            onClick = {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://help.flopram.com"))
                                runCatching { context.startActivity(intent) }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    item {
                        FlopramSecondaryButton(
                            text = "Email support",
                            onClick = {
                                val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@flopram.com"))
                                runCatching { context.startActivity(intent) }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    item {
                        FlopramActionRow(
                            "Invite a friend",
                            Icons.Filled.PersonAdd,
                            { onSelectSection("Invite a friend") },
                            supporting = "Share your invite code"
                        )
                    }
                    item {
                        FlopramActionRow(
                            "Advanced & diagnostics",
                            Icons.Filled.DeveloperMode,
                            { onSelectSection("Advanced & Diagnostics") },
                            supporting = "Labs, build details and diagnostics"
                        )
                    }
                }
                "Subscription" -> {
                    item {
                        val subscriptionScope = rememberCoroutineScope()
                        val currentTier = subscriptionInfo?.optString("effectiveTier")?.takeIf { it.isNotBlank() }
                            ?: subscriptionInfo?.optString("tier", "free").orEmpty().ifBlank { "free" }
                        val plans = listOf(
                            listOf("free", "Free", "", "Basic messaging · 1 GB storage · Basic stickers"),
                            listOf("premium", "Premium", "$4.99/mo", "Unlimited storage · All stickers · Advanced filters · Translation · Priority support · No ads"),
                            listOf("business", "Business", "$14.99/mo", "All Premium features · Verified badge · Business profile · Analytics · API access · Custom branding")
                        )
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Text("Your Flopram plan", color = FlopramPalette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                            Text("Choose your plan. Cancel anytime.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            if (subscriptionBusy || storageBusy) LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
                            subscriptionError?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
                            Text("Current plan: ${currentTier.replaceFirstChar { it.uppercase() }}", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                            val used = subscriptionInfo?.optLong("storageUsed", 0L)?.coerceAtLeast(0L) ?: 0L
                            val defaultLimit = if (currentTier.equals("free", true)) 1_073_741_824L else 0L
                            val limitValue = subscriptionInfo?.opt("storageLimit")
                            val limit = if (limitValue == null || limitValue == JSONObject.NULL) defaultLimit
                                else subscriptionInfo?.optLong("storageLimit", defaultLimit) ?: defaultLimit
                            Text("Storage used: ${used / (1024 * 1024)} MB" + if (limit > 0L) " of ${limit / (1024 * 1024)} MB" else " · unlimited", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                            if (limit > 0L) {
                                val progress = (used.toDouble() / limit.toDouble()).toFloat().coerceIn(0f, 1f)
                                LinearProgressIndicator(progress = progress, modifier = Modifier.fillMaxWidth().height(6.dp), color = if (progress >= 0.9f) FlopramPalette.danger else FlopramPalette.success, trackColor = Color(0xFF273449))
                            }
                            subscriptionInfo?.optString("endDate")?.takeIf { it.isNotBlank() && currentTier != "free" }?.let {
                                Text("Renews $it", color = FlopramPalette.textTertiary, fontSize = 10.sp)
                            }
                            plans.forEach { plan ->
                                val id = plan[0]
                                val active = currentTier.equals(id, true)
                                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).border(1.dp, if (active) FlopramPalette.accent else FlopramPalette.divider, RoundedCornerShape(15.dp)).padding(13.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text(plan[1], color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                        Text(plan[2], color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                    }
                                    Text(plan[3], color = FlopramPalette.textSecondary, fontSize = 11.sp)
                                    TextButton(enabled = !active && !subscriptionUpdating && !subscriptionBusy, onClick = {
                                        subscriptionScope.launch {
                                            subscriptionUpdating = true
                                            subscriptionError = null
                                            try { subscriptionInfo = onSettingsAction("subscription-set", JSONObject().put("tier", id)) }
                                            catch (e: Exception) { subscriptionError = e.message ?: "Subscription could not be updated." }
                                            finally { subscriptionUpdating = false }
                                        }
                                    }) {
                                        Text(when { active -> "Current"; subscriptionUpdating -> "Updating…"; id == "free" -> "Downgrade"; else -> "Subscribe" }, color = if (active) FlopramPalette.success else FlopramPalette.accent)
                                    }
                                }
                            }
                            Text("Test billing: selecting a paid tier activates it for 30 days without charging a card. Connect a payment provider before taking real payments.", color = FlopramPalette.textTertiary, fontSize = 10.sp)
                        }
                    }
                }
                "Business" -> {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Business profile", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            if (businessBusy) {
                                LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
                            } else {
                                if (businessProfile == null && businessLoaded) {
                                    Text("No business profile yet — fill in the details below to create one.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                }
                                OutlinedTextField(value = businessNameDraft, onValueChange = { businessNameDraft = it }, modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape, label = { Text("Business name") }, singleLine = true)
                                OutlinedTextField(value = businessCategoryDraft, onValueChange = { businessCategoryDraft = it }, modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape, label = { Text("Category") }, singleLine = true)
                                OutlinedTextField(value = businessAddressDraft, onValueChange = { businessAddressDraft = it }, modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape, label = { Text("Address") }, singleLine = true)
                                OutlinedTextField(value = businessWebsiteDraft, onValueChange = { businessWebsiteDraft = it }, modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape, label = { Text("Website (optional)") }, singleLine = true)
                                OutlinedTextField(value = businessDescriptionDraft, onValueChange = { businessDescriptionDraft = it }, modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape, label = { Text("Short description") }, minLines = 2, maxLines = 4)
                                businessError?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
                                FlopramPrimaryButton(
                                    text = "Save business profile",
                                    enabled = !accountBusy && businessNameDraft.isNotBlank(),
                                    onClick = {
                                        scope.launch {
                                            accountBusy = true
                                            try {
                                                onSettingsAction(
                                                    "business-profile-save",
                                                    JSONObject()
                                                        .put("businessName", businessNameDraft.trim())
                                                        .put("category", businessCategoryDraft.trim())
                                                        .put("description", businessDescriptionDraft.trim())
                                                        .put("address", businessAddressDraft.trim())
                                                        .put("website", businessWebsiteDraft.trim())
                                                )
                                                accountMessage = "Business profile saved."
                                            } catch (e: Exception) {
                                                accountMessage = e.message ?: "Business profile could not be saved."
                                            } finally { accountBusy = false }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                    item {
                        FlopramActionRow("Orders", Icons.Filled.ReceiptLong, { onOpenTab(MainTab.ORDERS) }, supporting = "Orders from your catalogue")
                    }
                    item {
                        FlopramActionRow("Cart", Icons.Filled.ShoppingCart, { onOpenTab(MainTab.CART) }, supporting = "Items from business catalogues")
                    }
                    item {
                        FlopramActionRow("Bookings", Icons.Filled.Event, { onOpenTab(MainTab.BOOKINGS) }, supporting = "Your service bookings")
                    }
                    item {
                        FlopramActionRow("Activity", Icons.Filled.History, { onSelectSection("Activity") }, supporting = "Orders and bookings")
                    }
                    if (accountMessage != null) {
                        item { Text(accountMessage.orEmpty(), color = FlopramPalette.textSecondary, fontSize = 12.sp) }
                    }
                }
                "Language" -> item {
                    ExploreLanguageScreen(onOpenAiTools = { onOpenTab(MainTab.AI) })
                }
                "Invite a friend" -> {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(FlopramPalette.surface).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Invite a friend", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            if (inviteBusy) {
                                LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
                            } else if (inviteCode != null) {
                                val inviteLink = "https://flopram.vercel.app/invite/$inviteCode"
                                Text(inviteLink, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                Text("Share this link to invite someone directly to Flopram. New accounts are credited to your invite.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    FlopramSecondaryButton(
                                        text = "Copy link",
                                        onClick = {
                                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            clipboard.setPrimaryClip(ClipData.newPlainText("Flopram invite link", inviteLink))
                                            Toast.makeText(context, "Invite link copied", Toast.LENGTH_SHORT).show()
                                        },
                                        modifier = Modifier.weight(1f)
                                    )
                                    FlopramPrimaryButton(
                                        text = "Share link",
                                        onClick = {
                                            val share = Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_TEXT, "Join me on Flopram: $inviteLink")
                                            }
                                            runCatching { context.startActivity(Intent.createChooser(share, "Share Flopram invite link")) }
                                        },
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            } else if (inviteError != null) {
                                Text(inviteError.orEmpty(), color = Color(0xFFFF9C9C), fontSize = 12.sp)
                            }
                        }
                    }
                }
                "Activity" -> {
                    item {
                        if (activityBusy) {
                            LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
                        } else if (activityInfo != null) {
                            val counts = activityInfo!!.optJSONObject("counts") ?: JSONObject()
                            Column(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                    .background(FlopramPalette.surface).padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text("Activity", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                Text("Active orders: " + counts.optInt("activeOrders", 0), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                                Text("Upcoming bookings: " + counts.optInt("upcomingBookings", 0), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                                Text("Pending orders: " + counts.optInt("pendingOrders", 0), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                                Text("Requested bookings: " + counts.optInt("requestedBookings", 0), color = FlopramPalette.textSecondary, fontSize = 13.sp)
                            }
                        } else if (activityError != null) {
                            Text(activityError.orEmpty(), color = Color(0xFFFF9C9C), fontSize = 12.sp)
                        }
                    }
                    val feed = activityInfo?.optJSONArray("feed") ?: JSONArray()
                    if (!activityBusy && activityInfo != null && feed.length() == 0) {
                        item {
                            FlopramEmptyState(
                                icon = Icons.Filled.History,
                                title = "No activity yet",
                                body = "Orders and bookings you make will show up here."
                            )
                        }
                    } else if (feed.length() > 0) {
                        items(feed.length()) { index ->
                            val entry = feed.optJSONObject(index) ?: JSONObject()
                            val title = entry.optString("title")
                                .ifBlank { entry.optString("businessName") }
                                .ifBlank { entry.optString("type").ifBlank { "Activity" } }
                            val subtitle = entry.optString("status")
                                .ifBlank { entry.optString("createdAt") }
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                                    .background(FlopramPalette.surface).padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(title, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    if (subtitle.isNotBlank()) Text(subtitle, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
                "Bookings" -> item {
                    FlopramActionRow("My bookings", Icons.Filled.Event, { onOpenTab(MainTab.BOOKINGS) }, supporting = "Request, view and cancel service bookings")
                }
                else -> item { SettingsInfoCard(section, "This section is not available in the current native build yet.") }
            }
        }
    }

    if (showDeleteAccount) {
        FlopramDialog(
            title = "Delete your account?",
            message = "This permanently deletes your account, messages, statuses and group memberships. This cannot be undone.",
            confirmLabel = "Delete my account",
            destructive = true,
            onDismissRequest = { showDeleteAccount = false },
            onConfirm = {
                showDeleteAccount = false
                scope.launch {
                    accountBusy = true
                    try {
                        // 4.4.5 — DELETE /api/auth/account, then sign out locally.
                        onSettingsAction("delete-account", JSONObject())
                        onAccountDeleted()
                    } catch (e: Exception) {
                        accountMessage = e.message ?: "Account could not be deleted."
                    } finally { accountBusy = false }
                }
            }
        )
    }

    avatarEditorUri?.let { uri ->
        ImageEditorDialog(
            sourceUri = uri,
            onCancel = { avatarEditorUri = null },
            onDone = { edited ->
                avatarEditorUri = null
                scope.launch {
                    accountBusy = true
                    accountMessage = null
                    try {
                        onUploadAvatar(edited)
                        accountMessage = "Profile photo updated."
                    } catch (e: Exception) {
                        accountMessage = e.message ?: "Profile photo could not be updated."
                    } finally { accountBusy = false }
                }
            }
        )
    }
}


private data class SettingsUser(
    val id: String,
    val username: String,
    val avatar: String?
)

private data class SettingsDevice(
    val id: String,
    val name: String,
    val userAgent: String,
    val lastSeenAt: String,
    val isCurrent: Boolean
)

private data class PrivacyVisibilityRule(
    val label: String,
    val selection: String,
    val update: (String) -> Unit,
    val field: String
)

@Composable
private fun PrivacySecuritySettingsContent(
    account: Account,
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject
) {
    val scope = rememberCoroutineScope()
    var lastSeen by remember(account.id) { mutableStateOf(account.lastSeenVisibility) }
    var profilePhoto by remember(account.id) { mutableStateOf(account.profilePicVisibility) }
    var about by remember(account.id) { mutableStateOf(account.aboutVisibility) }
    var status by remember(account.id) { mutableStateOf(account.statusVisibility) }
    var groups by remember(account.id) { mutableStateOf(account.groupsVisibility) }
    var readReceipts by remember(account.id) { mutableStateOf(account.showReadReceipts) }
    var disappearing by remember(account.id) { mutableIntStateOf(account.defaultDisappearingDuration) }
    var blockedIds by remember(account.id) {
        mutableStateOf(
            runCatching {
                val array = JSONArray(account.blockedUsers)
                buildList { for (i in 0 until array.length()) add(array.optString(i)) }
            }.getOrDefault(emptyList())
        )
    }
    var users by remember { mutableStateOf<List<SettingsUser>>(emptyList()) }
    var devices by remember { mutableStateOf<List<SettingsDevice>>(emptyList()) }
    var showBlocked by remember { mutableStateOf(false) }
    var showDevices by remember { mutableStateOf(false) }
    var linkDeviceCode by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var appLockEnabled by remember(account.id) { mutableStateOf(account.appLockEnabled) }
    var appLockPin by remember { mutableStateOf("") }
    var appLockBusy by remember { mutableStateOf(false) }
    var appLockMessage by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    fun save(field: String, value: String) {
        onUpdatePrivacy(JSONObject().put(field, value))
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Who can see my personal info", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        listOf(
            PrivacyVisibilityRule("Last seen and online", lastSeen, { value -> lastSeen = value }, "lastSeenVisibility"),
            PrivacyVisibilityRule("Profile picture", profilePhoto, { value -> profilePhoto = value }, "profilePicVisibility"),
            PrivacyVisibilityRule("About", about, { value -> about = value }, "aboutVisibility"),
            PrivacyVisibilityRule("Status", status, { value -> status = value }, "statusVisibility")
        ).forEach { rule ->
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                    .background(FlopramPalette.surface).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                Text(rule.label, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    listOf("everyone", "contacts", "nobody").forEach { option ->
                        FilterChip(
                            selected = rule.selection == option,
                            onClick = {
                                rule.update(option)
                                save(rule.field, option)
                            },
                            label = { Text(option.replaceFirstChar { it.uppercase() }, fontSize = 10.sp) }
                        )
                    }
                }
            }
        }

        SettingsSwitchRow(
            "Read receipts",
            "Control message read indicators",
            readReceipts
        ) {
            readReceipts = it
            onUpdatePrivacy(JSONObject().put("showReadReceipts", it))
        }

        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .background(FlopramPalette.surface).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text("Who can add me to groups", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                listOf("everyone", "contacts", "contacts_except").forEach { option ->
                    FilterChip(
                        selected = groups == option,
                        onClick = {
                            groups = option
                            onUpdatePrivacy(JSONObject().put("groupsVisibility", option))
                        },
                        label = { Text(if (option == "contacts_except") "Except" else option.replaceFirstChar { it.uppercase() }, fontSize = 10.sp) }
                    )
                }
            }
        }

        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .background(FlopramPalette.surface).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text("Default disappearing messages", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text("Applies to new chats only.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf(listOf(0, 60, 300), listOf(900, 3600, 86400)).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        row.forEach { seconds ->
                            FilterChip(
                                selected = disappearing == seconds,
                                onClick = {
                                    disappearing = seconds
                                    onUpdatePrivacy(JSONObject().put("defaultDisappearingDuration", seconds))
                                },
                                label = {
                                    Text(when (seconds) {
                                        0 -> "Off"
                                        60 -> "1 minute"
                                        300 -> "5 minutes"
                                        900 -> "15 minutes"
                                        3600 -> "1 hour"
                                        else -> "24 hours"
                                    }, fontSize = 10.sp)
                                }
                            )
                        }
                    }
                }
            }
        }

        Button(
            enabled = !busy,
            onClick = {
                showBlocked = true
                error = null
                scope.launch {
                    busy = true
                    try {
                        val response = onSettingsAction("users", JSONObject())
                        val array = response.optJSONArray("users") ?: JSONArray()
                        users = buildList {
                            for (i in 0 until array.length()) {
                                val user = array.optJSONObject(i) ?: continue
                                val id = user.optString("id")
                                if (id.isNotBlank() && id != account.id) {
                                    add(SettingsUser(id, user.optString("username", "Flopram user"), user.optString("avatar").takeIf { it.isNotBlank() && it != "null" }))
                                }
                            }
                        }
                    } catch (e: Exception) {
                        error = e.message ?: "Blocked contacts could not be loaded."
                    } finally { busy = false }
                }
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF171C2B))
        ) {
            Icon(Icons.Filled.Block, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Blocked contacts (${blockedIds.size})")
        }

        Button(
            enabled = !busy,
            onClick = {
                showDevices = true
                error = null
                scope.launch {
                    busy = true
                    try {
                        val response = onSettingsAction("linked-devices", JSONObject())
                        val array = response.optJSONArray("devices") ?: JSONArray()
                        devices = buildList {
                            for (i in 0 until array.length()) {
                                val device = array.optJSONObject(i) ?: continue
                                devices += SettingsDevice(
                                    id = device.optString("id"),
                                    name = device.optString("name", "Device"),
                                    userAgent = device.optString("userAgent", "Flopram"),
                                    lastSeenAt = device.optString("lastSeenAt"),
                                    isCurrent = device.optBoolean("isCurrent")
                                )
                            }
                        }
                    } catch (e: Exception) {
                        error = e.message ?: "Linked devices could not be loaded."
                    } finally { busy = false }
                }
            },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF171C2B))
        ) {
            Icon(Icons.Filled.Devices, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Linked devices")
        }

        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                .background(FlopramPalette.surface).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(9.dp)
        ) {
            Text("App lock", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            if (appLockEnabled) {
                Text(
                    "Enabled. Flopram will ask for your PIN when you return to the app after it leaves the foreground.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp
                )
                OutlinedButton(
                    enabled = !appLockBusy,
                    onClick = {
                        scope.launch {
                            appLockBusy = true
                            appLockMessage = null
                            try {
                                onSettingsAction("app-lock", JSONObject().put("enabled", false))
                                appLockEnabled = false
                                appLockMessage = "App lock disabled."
                            } catch (e: Exception) {
                                appLockMessage = e.message ?: "App lock could not be disabled."
                            } finally { appLockBusy = false }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Disable app lock") }
            } else {
                Text(
                    "Use a six-digit PIN to protect Flopram whenever you return to the app. Your PIN is stored as a server-side hash and is not saved on this device.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp
                )
                OutlinedTextField(
                    value = appLockPin,
                    onValueChange = { appLockPin = it.filter(Char::isDigit).take(6) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Choose a six-digit PIN") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    visualTransformation = PasswordVisualTransformation()
                )
                Button(
                    enabled = !appLockBusy && appLockPin.length == 6,
                    onClick = {
                        scope.launch {
                            appLockBusy = true
                            appLockMessage = null
                            try {
                                onSettingsAction(
                                    "app-lock",
                                    JSONObject().put("enabled", true).put("pin", appLockPin)
                                )
                                appLockEnabled = true
                                appLockPin = ""
                                appLockMessage = "App lock enabled. Enter your PIN to continue."
                            } catch (e: Exception) {
                                appLockMessage = e.message ?: "App lock could not be enabled."
                            } finally { appLockBusy = false }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text(if (appLockBusy) "Saving…" else "Enable app lock") }
            }
            appLockMessage?.let { Text(it, color = FlopramPalette.textSecondary, fontSize = 11.sp) }
        }
        error?.takeUnless { it.isTechnicalConnectivityError() }?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
    }

    if (showBlocked) {
        FlopramDialog(
            title = "Blocked contacts",
            onDismissRequest = { showBlocked = false },
            confirmLabel = "Done",
            onConfirm = { showBlocked = false },
            dismissLabel = null
        ) {
            Column(
                Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (users.isEmpty()) {
                    Text(if (busy) "Loading contacts…" else "No contacts available.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                } else {
                    users.forEach { user ->
                        val isBlocked = user.id in blockedIds
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(user.username, color = FlopramPalette.textPrimary, fontSize = 13.sp)
                                Text(if (isBlocked) "Blocked" else "Not blocked", color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            }
                            TextButton(
                                enabled = !busy,
                                onClick = {
                                    val next = if (isBlocked) blockedIds - user.id else blockedIds + user.id
                                    scope.launch {
                                        busy = true
                                        try {
                                            onSettingsAction(
                                                "blocked-users",
                                                JSONObject().put("blockedUsers", JSONArray(next))
                                            )
                                            blockedIds = next
                                        } catch (e: Exception) {
                                            error = e.message ?: "Block list could not be updated."
                                        } finally { busy = false }
                                    }
                                }
                            ) { Text(if (isBlocked) "Unblock" else "Block") }
                        }
                        HorizontalDivider(color = FlopramPalette.divider)
                    }
                }
            }
        }
    }

    if (showDevices) {
        FlopramDialog(
            title = "Linked devices",
            onDismissRequest = { showDevices = false },
            confirmLabel = "Done",
            onConfirm = { showDevices = false },
            dismissLabel = null
        ) {
            Column(
                Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Approve a companion device", color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text("Enter the 8-character code shown on the device you want to link.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                OutlinedTextField(
                    value = linkDeviceCode,
                    onValueChange = { linkDeviceCode = it.uppercase().filter { ch -> ch.isLetterOrDigit() || ch == '-' }.take(9) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    label = { Text("Pairing code") },
                    placeholder = { Text("ABCD-EFGH") }
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        enabled = !busy && linkDeviceCode.replace("-", "").length == 8,
                        onClick = {
                            scope.launch {
                                busy = true
                                error = null
                                try {
                                    onSettingsAction("link-device-deny", JSONObject().put("code", linkDeviceCode))
                                    linkDeviceCode = ""
                                    error = "Device request denied."
                                } catch (e: Exception) {
                                    error = e.message ?: "Device request could not be denied."
                                } finally { busy = false }
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) { Text("Deny") }
                    Button(
                        enabled = !busy && linkDeviceCode.replace("-", "").length == 8,
                        onClick = {
                            scope.launch {
                                busy = true
                                error = null
                                try {
                                    onSettingsAction("link-device-approve", JSONObject().put("code", linkDeviceCode))
                                    linkDeviceCode = ""
                                    showDevices = false
                                    error = "Device linked successfully."
                                } catch (e: Exception) {
                                    error = e.message ?: "Device could not be linked."
                                } finally { busy = false }
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) { Text(if (busy) "Working…" else "Approve device") }
                }
                HorizontalDivider(color = FlopramPalette.divider)
                Text("Linked devices", color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                if (devices.isEmpty()) {
                    Text(if (busy) "Loading devices…" else "No linked devices.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                } else {
                    devices.forEach { device ->
                        Column {
                            Text(device.name, color = FlopramPalette.textPrimary, fontSize = 13.sp)
                            Text(device.userAgent, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            Text("Last active: ${device.lastSeenAt}", color = FlopramPalette.textSecondary, fontSize = 10.sp)
                            if (device.isCurrent) {
                                Text("This device", color = FlopramPalette.success, fontSize = 11.sp)
                            } else {
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            try {
                                                onSettingsAction("revoke-device", JSONObject().put("id", device.id))
                                                devices = devices.filterNot { it.id == device.id }
                                            } catch (e: Exception) {
                                                error = e.message ?: "Device could not be removed."
                                            } finally { busy = false }
                                        }
                                    }
                                ) { Text("Remove device", color = Color(0xFFFF9292)) }
                            }
                        }
                        HorizontalDivider(color = FlopramPalette.divider)
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsValueRow(title: String, value: String) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .background(FlopramPalette.surface).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(title, color = FlopramPalette.textSecondary, fontSize = 12.sp)
        Text(value, color = FlopramPalette.textPrimary, fontSize = 15.sp)
    }
}

@Composable
private fun SettingsInfoCard(title: String, body: String) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
            .background(FlopramPalette.surface).padding(17.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Text(title, color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Text(body, color = FlopramPalette.textSecondary, fontSize = 13.sp, lineHeight = 19.sp)
    }
}

@Composable
private fun SettingsSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .background(FlopramPalette.surface).clickable { onCheckedChange(!checked) }
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, color = FlopramPalette.textPrimary, fontSize = 14.sp)
            Text(subtitle, color = FlopramPalette.textSecondary, fontSize = 11.sp)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
@Composable
private fun NativePrivacySettingsDialog(
    account: Account,
    onDismiss: () -> Unit,
    onSave: (JSONObject) -> Unit
) {
    var readReceipts by remember(account.id) { mutableStateOf(account.showReadReceipts) }
    var protectIp by remember(account.id) { mutableStateOf(account.protectIpInCalls) }
    var linkPreviewsDisabled by remember(account.id) { mutableStateOf(account.linkPreviewsDisabled) }
    var lastSeen by remember(account.id) { mutableStateOf(account.lastSeenVisibility) }
    var profilePhoto by remember(account.id) { mutableStateOf(account.profilePicVisibility) }
    var about by remember(account.id) { mutableStateOf(account.aboutVisibility) }
    var status by remember(account.id) { mutableStateOf(account.statusVisibility) }
    var groups by remember(account.id) { mutableStateOf(account.groupsVisibility) }
    var disappearing by remember(account.id) { mutableStateOf(account.defaultDisappearingDuration) }
    val options = listOf("everyone", "contacts", "nobody")
    val labels = mapOf("everyone" to "Everyone", "contacts" to "Contacts", "nobody" to "Nobody")
    FlopramDialog(
        title = "Privacy and security",
        onDismissRequest = onDismiss,
        confirmLabel = "Save",
        onConfirm = {
            onSave(JSONObject().put("showReadReceipts", readReceipts).put("protectIpInCalls", protectIp)
                .put("linkPreviewsDisabled", linkPreviewsDisabled).put("lastSeenVisibility", lastSeen)
                .put("profilePicVisibility", profilePhoto).put("aboutVisibility", about).put("statusVisibility", status)
                .put("groupsVisibility", groups).put("defaultDisappearingDuration", disappearing))
            onDismiss()
        },
        dismissLabel = "Cancel"
    ) {
        Column(
            Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text("Who can see your information", color = FlopramPalette.textSecondary, fontSize = 12.sp)
            listOf(
                Triple("Last seen", lastSeen, { v: String -> lastSeen = v }),
                Triple("Profile photo", profilePhoto, { v: String -> profilePhoto = v }),
                Triple("About", about, { v: String -> about = v }),
                Triple("Status", status, { v: String -> status = v })
            ).forEach { (label, value, change) ->
                Column {
                    Text(label, color = FlopramPalette.textPrimary, fontSize = 13.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        options.forEach { option ->
                            FilterChip(selected = value == option, onClick = { change(option) }, label = { Text(labels[option] ?: option, fontSize = 10.sp) })
                        }
                    }
                }
            }
            HorizontalDivider()
            NotificationSwitch("Read receipts", "Control message read indicators", readReceipts) { readReceipts = it }
            NotificationSwitch("Protect IP in calls", "Use the server call privacy preference", protectIp) { protectIp = it }
            NotificationSwitch("Disable link previews", "Do not generate previews for shared links", linkPreviewsDisabled) { linkPreviewsDisabled = it }
            Text("Who can add you to groups", color = FlopramPalette.textPrimary, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf("everyone", "contacts", "contacts_except").forEach { option ->
                    FilterChip(selected = groups == option, onClick = { groups = option }, label = { Text(if (option == "contacts_except") "Except" else labels[option] ?: option, fontSize = 10.sp) })
                }
            }
            Text("Default disappearing messages", color = FlopramPalette.textPrimary, fontSize = 13.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf(0, 60, 300, 900, 3600, 86400).forEach { seconds ->
                    FilterChip(selected = disappearing == seconds, onClick = { disappearing = seconds }, label = { Text(when (seconds) { 0 -> "Off"; 60 -> "1m"; 300 -> "5m"; 900 -> "15m"; 3600 -> "1h"; else -> "24h" }, fontSize = 10.sp) })
                }
            }
            Text("Ghost Mode is available under Advanced & Diagnostics → Labs, where its server-side behaviour and limits are explained.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
        }
    }
}

@Composable
private fun NotificationSettingsDialog(onDismiss: () -> Unit) {
    val context = LocalContext.current
    var messagesEnabled by remember { mutableStateOf(NotificationPreferences.messagesEnabled(context)) }
    var callsEnabled by remember { mutableStateOf(NotificationPreferences.callsEnabled(context)) }
    var groupsEnabled by remember { mutableStateOf(NotificationPreferences.groupsEnabled(context)) }
    var statusEnabled by remember { mutableStateOf(NotificationPreferences.statusEnabled(context)) }
    var bannerMode by remember { mutableStateOf(NotificationPreferences.bannerMode(context)) }
    var previewMode by remember { mutableStateOf(NotificationPreferences.previewMode(context)) }
    val connected by NotificationServiceStatus.connected.collectAsState()
    val running by NotificationServiceStatus.running.collectAsState()
    val allowed = FlopramNotifications.areNotificationsEnabled(context)

    FlopramDialog(
        title = "Notifications",
        onDismissRequest = onDismiss,
        confirmLabel = "Done",
        onConfirm = onDismiss,
        dismissLabel = null
    ) {
        Column(
            Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
                Text(
                    if (allowed) {
                        "Controls what this phone shows and how much of a message appears on the lock screen."
                    } else {
                        "Android is blocking Flopram notifications. Allow them in system settings to receive messages and calls."
                    },
                    color = FlopramPalette.textSecondary,
                    fontSize = 13.sp
                )

                NotificationSwitch(
                    title = "Message notifications",
                    subtitle = "New messages from your conversations",
                    checked = messagesEnabled
                ) {
                    messagesEnabled = it
                    NotificationPreferences.setMessagesEnabled(context, it)
                }
                NotificationSwitch(
                    title = "Call notifications",
                    subtitle = "Incoming and missed calls",
                    checked = callsEnabled
                ) {
                    callsEnabled = it
                    NotificationPreferences.setCallsEnabled(context, it)
                }
                NotificationSwitch(
                    title = "Group notifications",
                    subtitle = "New messages from groups",
                    checked = groupsEnabled
                ) {
                    groupsEnabled = it
                    NotificationPreferences.setGroupsEnabled(context, it)
                }
                NotificationSwitch(
                    title = "Status notifications",
                    subtitle = "New status updates from your contacts",
                    checked = statusEnabled
                ) {
                    statusEnabled = it
                    NotificationPreferences.setStatusEnabled(context, it)
                }

                Text("Show notification banner", color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NotificationBannerMode.entries.forEach { mode ->
                        FilterChip(
                            selected = bannerMode == mode,
                            onClick = {
                                bannerMode = mode
                                NotificationPreferences.setBannerMode(context, mode)
                            },
                            label = { Text(mode.label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = Color.White,
                                selectedLabelColor = Color(0xFF101522),
                                labelColor = FlopramPalette.textSecondary
                            )
                        )
                    }
                }

                Text("Message previews", color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NotificationPreviewMode.entries.forEach { mode ->
                        FilterChip(
                            selected = previewMode == mode,
                            onClick = {
                                previewMode = mode
                                NotificationPreferences.setPreviewMode(context, mode)
                            },
                            label = { Text(mode.label) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = Color.White,
                                selectedLabelColor = Color(0xFF101522),
                                labelColor = FlopramPalette.textSecondary
                            )
                        )
                    }
                }

                HorizontalDivider(color = FlopramPalette.divider)
                Text(
                    when {
                        !allowed -> "Background delivery: blocked by Android"
                        connected -> "Background delivery: connected"
                        running -> "Background delivery: reconnecting"
                        else -> "Background delivery: stopped"
                    },
                    color = if (connected) FlopramPalette.success else FlopramPalette.textSecondary,
                    fontSize = 12.sp
                )
                Text(
                    "Delivery uses a secure background connection. A force-stopped app resumes when you open it again.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { FlopramNotifications.showTestNotification(context) }) {
                        Text("Send test")
                    }
                    TextButton(onClick = {
                        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runCatching { context.startActivity(intent) }
                    }) {
                        Text("System settings")
                    }
                }
        }
    }
}

@Composable
private fun NotificationSwitch(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable {
            onCheckedChange(!checked)
        }.padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text(subtitle, color = FlopramPalette.textSecondary, fontSize = 11.sp)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun ProfileRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: (() -> Unit)? = null
) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 6.dp).clip(RoundedCornerShape(16.dp))
            .background(FlopramPalette.surface)
            .clickable(enabled = onClick != null) { onClick?.invoke() }
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = FlopramPalette.textSecondary)
        Spacer(Modifier.width(14.dp))
        Text(label, color = FlopramPalette.textPrimary, fontSize = 15.sp)
        Spacer(Modifier.weight(1f))
        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
    }
}

private fun chatTimestamp(value: String): String {
    if (value.isBlank()) return ""
    return runCatching {
        val zone = java.time.ZoneId.systemDefault()
        val dateTime = java.time.Instant.parse(value).atZone(zone)
        val now = java.time.ZonedDateTime.now(zone)
        when {
            dateTime.toLocalDate() == now.toLocalDate() -> dateTime.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
            dateTime.year == now.year -> dateTime.format(java.time.format.DateTimeFormatter.ofPattern("d MMM"))
            else -> dateTime.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yy"))
        }
    }.getOrDefault("")
}

@Composable
private fun BottomNavigationBar(
    tab: MainTab,
    profileAvatar: String?,
    profileName: String,
    unreadMessages: Int,
    newStatusUsers: Int,
    missedCalls: Int,
    exploreActive: Boolean,
    onExplore: () -> Unit,
    onSelect: (MainTab) -> Unit
) {
    // 4.4.6 — dock: Home, Chats, Updates, Calls, Communities, Explore,
    // You. AI is no longer a dock destination (still reachable via the
    // Explore sheet, the Home "AI" tile and Settings → AI); Home was
    // previously reachable only by tapping the logo in the header.
    val selectedTab = when (tab) {
        MainTab.CHANNELS -> MainTab.UPDATES
        MainTab.FILES, MainTab.PAYMENTS, MainTab.ORDERS, MainTab.FOLDERS, MainTab.GHOST,
        MainTab.CART, MainTab.BOOKINGS -> MainTab.YOU
        MainTab.EXPLORE -> MainTab.YOU // full Explore screen highlights You, like Orders; the Explore dock item is the sheet
        else -> tab
    }
    val destinations = listOf(
        Triple(MainTab.CHATS, "Chats", Icons.Filled.ChatBubble),
        Triple(MainTab.UPDATES, "Updates", Icons.Filled.Circle),
        Triple(MainTab.CALLS, "Calls", Icons.Filled.Call),
        Triple(MainTab.COMMUNITIES, "Communities", Icons.Filled.Groups)
    )
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp)
            .clip(RoundedCornerShape(26.dp))
            .background(FlopramPalette.surface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(26.dp))
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 8.dp, vertical = 7.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        destinations.forEach { (destination, label, icon) ->
            DockItem(
                label = label,
                icon = icon,
                selected = selectedTab == destination,
                badge = when (destination) {
                    MainTab.CHATS -> unreadMessages.takeIf { it > 0 }?.let { if (it > 99) "99+" else it.toString() }
                    MainTab.CALLS -> missedCalls.takeIf { it > 0 }?.let { if (it > 9) "9+" else it.toString() }
                    MainTab.UPDATES -> newStatusUsers.takeIf { it > 0 }?.let { if (it > 99) "99+" else it.toString() }
                    else -> null
                },
                onClick = { onSelect(destination) }
            )
        }
        DockItem(
            label = "Explore",
            icon = Icons.Filled.GridView,
            selected = exploreActive,
            onClick = onExplore
        )
        DockItem(
            label = "You",
            icon = Icons.Filled.Person,
            avatarUrl = profileAvatar,
            avatarName = profileName,
            selected = selectedTab == MainTab.YOU,
            onClick = { onSelect(MainTab.YOU) }
        )
    }
}

@Composable
private fun DockItem(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    selected: Boolean,
    avatarUrl: String? = null,
    avatarName: String = "You",
    badge: String? = null,
    dot: Boolean = false,
    onClick: () -> Unit
) {
    Column(
        Modifier.width(50.dp).clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 4.dp, horizontal = 1.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(contentAlignment = Alignment.TopEnd) {
            if (label == "You" && !avatarUrl.isNullOrBlank()) {
                AsyncImage(
                    model = absoluteMediaUrl(avatarUrl),
                    contentDescription = "$avatarName profile",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(25.dp).clip(CircleShape)
                        .then(if (selected) Modifier.border(2.dp, FlopramPalette.primary, CircleShape) else Modifier)
                )
            } else {
                Icon(
                    icon,
                    contentDescription = label,
                    tint = if (selected) FlopramPalette.primary else FlopramPalette.textSecondary,
                    modifier = Modifier.size(23.dp)
                )
            }
            if (badge != null) {
                Text(
                    badge,
                    color = Color(0xFF020409),
                    fontSize = 8.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.offset(x = 9.dp, y = (-6).dp)
                        .clip(CircleShape)
                        .background(FlopramPalette.primary)
                        .padding(horizontal = 4.dp, vertical = 1.dp)
                )
            } else if (dot) {
                Box(
                    Modifier.offset(x = 3.dp, y = (-2).dp).size(8.dp).clip(CircleShape)
                        .background(FlopramPalette.success)
                        .border(1.5.dp, Color(0xF20A0A0C), CircleShape)
                )
            }
        }
        Spacer(Modifier.height(3.dp))
        Text(
            label,
            color = if (selected) FlopramPalette.primary else FlopramPalette.textSecondary,
            fontSize = 9.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            softWrap = false
        )
        Spacer(Modifier.height(2.dp))
        Box(
            Modifier.width(if (selected) 12.dp else 0.dp)
                .height(3.dp).clip(CircleShape)
                .background(if (selected) FlopramPalette.primary else Color.Transparent)
        )
    }
}

@Composable
private fun FlopramTopBar(
    account: Account,
    tab: MainTab,
    showHomeButton: Boolean,
    pageTitle: String,
    onBack: () -> Unit,
    showExplore: Boolean,
    onExploreChange: (Boolean) -> Unit,
    onSearch: () -> Unit = {},
    onOpenSettings: () -> Unit,
    onSelect: (MainTab) -> Unit
) {
    Row(
        Modifier.fillMaxWidth().padding(start = 20.dp, end = 18.dp, top = 12.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (showHomeButton) {
            AsyncImage(
                model = R.drawable.flopram_logo,
                contentDescription = "Return to Flopram home",
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(44.dp).clip(CircleShape)
                    .border(1.dp, FlopramPalette.divider, CircleShape)
                    .clickable { onSelect(MainTab.HOME) }
            )
        } else {
            IconButton(
                onClick = onBack,
                modifier = Modifier.size(44.dp)
            ) {
                Icon(Icons.Filled.ArrowBack, contentDescription = "Back", tint = FlopramPalette.textPrimary)
            }
        }
        Spacer(Modifier.width(12.dp))
        Text(
                pageTitle,
                modifier = Modifier.weight(1f),
                color = FlopramPalette.textPrimary,
                fontSize = 23.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        Spacer(Modifier.weight(1f))
        if (showHomeButton) {
            // Search Anything is available on major pages, not nested detail pages.
            IconButton(onClick = onSearch, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Outlined.Search, contentDescription = "Search all messages", tint = FlopramPalette.textSecondary, modifier = Modifier.size(24.dp))
            }
        }

    }

    if (showExplore) {
        FlopramSheet(
            title = "Explore",
            subtitle = "Every Flopram destination, one tap away.",
            onDismissRequest = { onExploreChange(false) }
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "Home", Icons.Filled.Home, FlopramPalette.primary) {
                    onExploreChange(false); onSelect(MainTab.HOME)
                }
                ExploreSheetTile(Modifier.weight(1f), "Chats", Icons.Filled.ChatBubble, FlopramPalette.primary) {
                    onExploreChange(false); onSelect(MainTab.CHATS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Updates", Icons.Filled.Circle, FlopramPalette.cyan) {
                    onExploreChange(false); onSelect(MainTab.UPDATES)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "Channels", Icons.Filled.Campaign, FlopramPalette.violet) {
                    onExploreChange(false); onSelect(MainTab.CHANNELS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Calls", Icons.Filled.Call, FlopramPalette.success) {
                    onExploreChange(false); onSelect(MainTab.CALLS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Communities", Icons.Filled.Groups, FlopramPalette.cyan) {
                    onExploreChange(false); onSelect(MainTab.COMMUNITIES)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "AI", Icons.Filled.AutoAwesome, FlopramPalette.violet) {
                    onExploreChange(false); onSelect(MainTab.AI)
                }
                ExploreSheetTile(Modifier.weight(1f), "Saved", Icons.Filled.Bookmark, FlopramPalette.warning) {
                    onExploreChange(false); onSelect(MainTab.SAVED)
                }
                ExploreSheetTile(Modifier.weight(1f), "Files", Icons.Filled.FolderOpen, FlopramPalette.cyan) {
                    onExploreChange(false); onSelect(MainTab.FILES)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "Payments", Icons.Filled.Wallet, FlopramPalette.success) {
                    onExploreChange(false); onSelect(MainTab.PAYMENTS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Orders", Icons.Filled.ReceiptLong, FlopramPalette.primary) {
                    onExploreChange(false); onSelect(MainTab.ORDERS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Folders", Icons.Filled.Folder, FlopramPalette.warning) {
                    onExploreChange(false); onSelect(MainTab.FOLDERS)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "Ghost", Icons.Filled.VisibilityOff, FlopramPalette.textSecondary) {
                    onExploreChange(false); onSelect(MainTab.GHOST)
                }
                ExploreSheetTile(Modifier.weight(1f), "Settings", Icons.Filled.Settings, FlopramPalette.textSecondary) {
                    onExploreChange(false); onOpenSettings()
                }
                // 4.4.6 — business discovery was reachable from Home and the
                // Businesses tab but not from Explore; it fills the last slot.
                ExploreSheetTile(Modifier.weight(1f), "Discover", Icons.Filled.Storefront, FlopramPalette.primary) {
                    onExploreChange(false); onSelect(MainTab.BUSINESSES)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ExploreSheetTile(Modifier.weight(1f), "Cart", Icons.Filled.ShoppingCart, FlopramPalette.primary) {
                    onExploreChange(false); onSelect(MainTab.CART)
                }
                ExploreSheetTile(Modifier.weight(1f), "Bookings", Icons.Filled.Event, FlopramPalette.cyan) {
                    onExploreChange(false); onSelect(MainTab.BOOKINGS)
                }
                ExploreSheetTile(Modifier.weight(1f), "Explore", Icons.Filled.Explore, FlopramPalette.violet) {
                    onExploreChange(false); onSelect(MainTab.EXPLORE)
                }
            }
        }
    }
}

@Composable
private fun ExploreSheetTile(
    modifier: Modifier,
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tint: Color,
    onClick: () -> Unit
) {
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.04f))
            .border(1.dp, Color.White.copy(alpha = 0.06f), RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp)
    ) {
        Box(
            Modifier
                .size(42.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(
                    Brush.linearGradient(
                        listOf(tint.copy(alpha = 0.24f), FlopramPalette.violet.copy(alpha = 0.16f))
                    )
                )
                .border(1.dp, tint.copy(alpha = 0.22f), RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
        }
        Text(
            label,
            color = FlopramPalette.textPrimary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

/** Reads at most 1,000 phone numbers after the user explicitly chooses contact sync. */
private fun readFlopramContactPhoneNumbers(context: Context): List<String> {
    val numbers = linkedSetOf<String>()
    val projection = arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER)
    context.contentResolver.query(
        ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
        projection,
        null,
        null,
        null
    )?.use { cursor ->
        val index = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
        if (index >= 0) {
            while (cursor.moveToNext() && numbers.size < 1000) {
                cursor.getString(index)?.trim()?.takeIf { it.isNotBlank() }?.let(numbers::add)
            }
        }
    }
    return numbers.toList()
}

/** Reads at most 1,000 email addresses after the user explicitly chooses contact sync. */
private fun readFlopramContactEmails(context: Context): List<String> {
    val emails = linkedSetOf<String>()
    val projection = arrayOf(ContactsContract.CommonDataKinds.Email.ADDRESS)
    context.contentResolver.query(
        ContactsContract.CommonDataKinds.Email.CONTENT_URI,
        projection,
        null,
        null,
        null
    )?.use { cursor ->
        val index = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.ADDRESS)
        if (index >= 0) {
            while (cursor.moveToNext() && emails.size < 1000) {
                cursor.getString(index)?.trim()?.lowercase()?.takeIf { it.contains("@") }?.let(emails::add)
            }
        }
    }
    return emails.toList()
}

