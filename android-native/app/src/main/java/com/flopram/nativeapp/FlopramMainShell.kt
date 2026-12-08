@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)

package com.flopram.nativeapp

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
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
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import coil.compose.AsyncImage
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import android.Manifest
import android.content.Context
import android.app.DownloadManager
import android.os.Environment
import android.widget.Toast
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.net.Uri
import android.provider.Settings
import android.widget.MediaController
import android.widget.VideoView
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collect
import org.json.JSONArray
import org.json.JSONObject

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
    YOU("You")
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
    onRefreshStatuses: () -> Unit,
    onCreateStatus: (String, String, Uri?) -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    groupStatusGroups: List<NativeStatusGroup>,
    groupStatusesLoading: Boolean,
    groupStatusesError: String?,
    onRefreshGroupStatuses: () -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit,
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
    onOpenBusinessChat: (String, String, String?) -> Unit,
    onStartDirectChat: (String, String, String?) -> Unit,
    onCreateGroupChat: (String, List<String>) -> Unit,
    onSignOut: () -> Unit
) {
    val appearanceContext = LocalContext.current
    LaunchedEffect(Unit) { NativeAppearancePreferences.load(appearanceContext) }
    var tab by remember { mutableStateOf(MainTab.HOME) }
    var previousTab by remember { mutableStateOf(MainTab.HOME) }
    var query by remember { mutableStateOf("") }
    var chatFilter by remember { mutableStateOf("All") }
    var newChatRequest by remember { mutableIntStateOf(0) }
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
    val returnHome = {
        tab = when (tab) {
            MainTab.YOU -> if (previousTab != MainTab.YOU) previousTab else MainTab.HOME
            MainTab.FILES, MainTab.PAYMENTS, MainTab.ORDERS, MainTab.FOLDERS -> MainTab.YOU
            MainTab.UPDATES, MainTab.CHANNELS, MainTab.COMMUNITIES -> MainTab.SPACES
            else -> MainTab.HOME
        }
    }

    Column(
        Modifier.fillMaxSize().background(FlopramPalette.background)
    ) {
        if (selectedChat == null) {
            FlopramTopBar(
                account = account,
                tab = tab,
                onBack = returnHome,
                onOpenSettings = openSettings,
                onSelect = { destination -> tab = destination }
            )
            Box(Modifier.weight(1f).fillMaxWidth()) {
                when (tab) {
                    MainTab.HOME -> HomeScreen(
                        account = account,
                        chats = chats,
                        statusGroups = statusGroups,
                        callHistory = callHistory,
                        onSettingsAction = onSettingsAction,
                        onOpenBusinessChat = onOpenBusinessChat,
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
                    MainTab.SPACES -> SpacesScreen(onSelect = { destination ->
                        tab = when (destination) {
                            "updates" -> MainTab.UPDATES
                            "channels" -> MainTab.CHANNELS
                            "communities" -> MainTab.COMMUNITIES
                            "ai" -> MainTab.AI
                            "businesses" -> MainTab.BUSINESSES
                            else -> MainTab.SPACES
                        }
                    })
                    MainTab.BUSINESSES -> BusinessDiscoveryScreen(onSettingsAction = onSettingsAction, onOpenChat = onOpenBusinessChat)
                    MainTab.CHATS -> ChatsScreen(
                        chats = visibleChats,
                        statusGroups = statusGroups,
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
                    MainTab.UPDATES -> UpdatesScreen(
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
                        onReplyToStatus = onReplyToStatus
                    )
                    MainTab.CHANNELS -> if (selectedChannel != null) {
                        Column(Modifier.fillMaxSize()) {
                            TextButton(
                                onClick = onCloseChannel,
                                modifier = Modifier.padding(start = 14.dp, top = 2.dp)
                            ) {
                                Icon(Icons.Filled.ArrowBack, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("Channels")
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
                    } else {
                        ChannelsScreen(
                            myChannels = myChannels,
                            discoverChannels = discoverChannels,
                            loading = channelsLoading,
                            error = channelsError,
                            onRefresh = onRefreshChannels,
                            onOpenChannel = onOpenChannel,
                            onToggleFollow = onToggleChannelFollow,
                            onSaveChannel = onSaveChannel
                        )
                    }
                    MainTab.CALLS -> CallsScreen(callHistory, contacts, callsLoadError, onStartCall)
                    MainTab.COMMUNITIES -> CommunitiesScreen(
                        accountId = account.id,
                        chats = chats,
                        onOpenChat = onOpenChat,
                        onAction = onSettingsAction,
                        onUpdateCommunity = onUpdateCommunity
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
                        statusGroups = statusGroups,
                        myChannels = myChannels,
                        onSignOut = onSignOut,
                        onUpdatePrivacy = onUpdatePrivacy,
                        onSettingsAction = onSettingsAction,
                        onUploadAvatar = onUploadAvatar,
                        onOpenGhostMode = { tab = MainTab.GHOST },
                        onOpenTab = { tab = it }
                    )
                }
            }
            BottomNavigationBar(
                tab = tab,
                account = account,
                chats = chats,
                statusGroups = statusGroups,
                callHistory = callHistory,
                onSelect = { destination ->
                    if (destination == MainTab.YOU) openSettings() else tab = destination
                }
            )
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
                }
            )
        }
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
    onStartCall: (CallMediaType) -> Unit
) {
    val context = LocalContext.current
    var showAttachmentOptions by remember { mutableStateOf(false) }
    var showEmojiPicker by remember { mutableStateOf(false) }
    var showScheduleSheet by remember(chat.id) { mutableStateOf(false) }
    var showPaymentSheet by remember(chat.id) { mutableStateOf(false) }
    var showContactSheet by remember(chat.id) { mutableStateOf(false) }
    var showPollSheet by remember(chat.id) { mutableStateOf(false) }
    var showWallpaperSheet by remember(chat.id) { mutableStateOf(false) }
    var wallpaper by remember(chat.id) { mutableStateOf(chat.wallpaper) }
    var viewerUrl by remember(chat.id) { mutableStateOf<String?>(null) }
    var showSearch by remember(chat.id) { mutableStateOf(false) }
    var searchQuery by remember(chat.id) { mutableStateOf("") }
    var searchResults by remember(chat.id) { mutableStateOf<List<NativeMessage>>(emptyList()) }
    var searching by remember(chat.id) { mutableStateOf(false) }
    var searchError by remember(chat.id) { mutableStateOf<String?>(null) }
    var sendViewOnce by remember(chat.id) { mutableStateOf(false) }
    var viewOnceBusy by remember(chat.id) { mutableStateOf(false) }
    var isRecording by remember { mutableStateOf(false) }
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
    val attachmentPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        when {
            uris.isEmpty() -> Unit
            uris.size == 1 -> {
                val uri = uris.first()
                val mime = context.contentResolver.getType(uri)
                when {
                    mime?.startsWith("image/") == true -> editorUri = uri
                    mime?.startsWith("video/") == true -> videoEditorUri = uri
                    else -> onSendAttachment(uri)
                }
            }
            else -> {
                // Preserve the single-item editor flow; multi-select sends each
                // chosen asset in order so users can share albums in one action.
                uris.forEach(onSendAttachment)
            }
        }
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
            delay(500)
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
    Box(Modifier.fillMaxSize()) {
        WallpaperBackdrop(wallpaper)
        Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack, modifier = Modifier.size(38.dp)) { Icon(Icons.Filled.ArrowBack, contentDescription = "Back", tint = Color.White) }
            Box {
                Box(Modifier.size(36.dp).clip(CircleShape).background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))).clickable { if (chat.isGroup) showGroupInfo = true else showProfilePreview = true }, contentAlignment = Alignment.Center) {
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
                Text(chat.title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.clickable { if (chat.isGroup) showGroupInfo = true else showProfilePreview = true })
                Text(
                    typingLabel ?: when {
                        chat.isGroup -> "Group conversation"
                        peer?.online == true -> "Online"
                        peer?.lastSeen != null -> "Last seen ${nativeClockTime(peer.lastSeen)}"
                        chat.peerId != null -> "Offline · Tap to call"
                        else -> "Conversation"
                    },
                    color = if (peer?.online == true) FlopramPalette.success else FlopramPalette.textSecondary,
                    fontSize = 12.sp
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
                    IconButton(onClick = { onStartCall(CallMediaType.VOICE) }) {
                        Icon(Icons.Filled.Call, contentDescription = "Voice call", tint = FlopramPalette.primary)
                    }
                    IconButton(onClick = { onStartCall(CallMediaType.VIDEO) }) {
                        Icon(Icons.Filled.Videocam, contentDescription = "Video call", tint = FlopramPalette.primary)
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
                shape = RoundedCornerShape(16.dp),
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
        }
        if (showProfilePreview) {
            FlopramSheet(
                onDismissRequest = { showProfilePreview = false },
                title = chat.title,
                subtitle = if (chat.isGroup) "Group conversation" else peer?.username?.let { "@$it" } ?: "Flopram user"
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(54.dp).clip(CircleShape).background(FlopramPalette.elevatedSurface), contentAlignment = Alignment.Center) {
                        Text(chat.title.take(1).uppercase(), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        if (!peerAvatar.isNullOrBlank()) AsyncImage(model = absoluteMediaUrl(peerAvatar), contentDescription = "Profile picture", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
                    }
                    Column(Modifier.weight(1f)) {
                        if (!chat.isGroup) Text(if (peer?.online == true) "Online" else "Offline", color = if (peer?.online == true) FlopramPalette.success else FlopramPalette.textSecondary, fontSize = 12.sp)
                        else Text("${chat.memberIds.size} members", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                    }
                }
                Column(Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (!chat.isGroup) {
                        peer?.customStatus?.takeIf { it.isNotBlank() }?.let {
                            Text(it, color = FlopramPalette.textPrimary, fontSize = 14.sp, lineHeight = 19.sp)
                        }
                        peer?.lastSeen?.let { SettingsValueRow("Last seen", nativeClockTime(it)) }
                        Text("Common groups", color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold)
                        if (commonGroups.isEmpty()) Text("No common groups found.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        else commonGroups.forEach { group ->
                            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(FlopramPalette.surface).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Filled.Groups, contentDescription = null, tint = FlopramPalette.accent)
                                Spacer(Modifier.width(8.dp))
                                Text(group.title, color = FlopramPalette.textPrimary, fontSize = 13.sp)
                            }
                        }
                        if (chat.peerId != null) {
                            FlopramActionRow("View channel", Icons.Filled.Podcasts, {
                                profileScope.launch {
                                    profileActionError = null
                                    try { onViewUserChannel(chat.peerId) }
                                    catch (e: Exception) { profileActionError = e.message ?: "Could not open this user channel." }
                                }
                            })
                        }
                        profileActionError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
                    }
                }
                if (!chat.isGroup && chat.peerId != null) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        FlopramActionRow("Voice call", Icons.Filled.Call, {
                            showProfilePreview = false
                            onStartCall(CallMediaType.VOICE)
                        }, modifier = Modifier.weight(1f))
                        FlopramActionRow("Video call", Icons.Filled.Videocam, {
                            showProfilePreview = false
                            onStartCall(CallMediaType.VIDEO)
                        }, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        if (showGroupInfo) {
            GroupInfoSheet(
                chatId = chat.id,
                accountId = account.id,
                contacts = contacts,
                onDismiss = { showGroupInfo = false },
                onChanged = { onRefreshChats() },
                onLeft = {
                    showGroupInfo = false
                    onRefreshChats()
                    onBack()
                }
            )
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
                FlopramActionRow(if (chat.isGroup) "Group information" else "View profile", Icons.Filled.Person, {
                    showConversationOptions = false
                    if (chat.isGroup) showGroupInfo = true else showProfilePreview = true
                })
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
        error?.let { Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp)) }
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
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            listOf("😀", "😂", "🥰", "😍", "😊", "😭", "👍", "❤️", "🔥", "🎉", "🙏", "👏").forEach { emoji ->
                Text(emoji, fontSize = 23.sp, modifier = Modifier.clickable { onDraft(draft + emoji) })
            }
            Text(
                "More",
                color = FlopramPalette.accent,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { showEmojiPicker = true }.padding(horizontal = 6.dp, vertical = 6.dp)
            )
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = { showAttachmentOptions = true }, enabled = !busy && !isRecording) { Icon(Icons.Filled.AttachFile, contentDescription = "Share media", tint = FlopramPalette.textSecondary) }
            OutlinedTextField(
                value = draft,
                onValueChange = onDraft,
                modifier = Modifier.weight(1f),
                placeholder = { Text("Message", color = FlopramPalette.textSecondary) },
                shape = RoundedCornerShape(24.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                    focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider
                )
            )
            Spacer(Modifier.width(8.dp))
            if (isRecording) {
                Text(
                    "%d:%02d".format(recordingElapsedSeconds / 60, recordingElapsedSeconds % 60),
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 5.dp)
                )
                TextButton(onClick = { cancelVoiceRecording() }, enabled = !busy) {
                    Text("Cancel", color = FlopramPalette.danger, fontSize = 12.sp)
                }
                IconButton(onClick = { finishVoiceRecording() }, enabled = !busy, modifier = Modifier.size(50.dp).clip(CircleShape).background(FlopramPalette.danger)) { Icon(Icons.Filled.Stop, contentDescription = "Stop and send voice note", tint = Color.White) }
            } else if (draft.isBlank()) {
                IconButton(onClick = {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) beginVoiceRecording()
                    else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                }, enabled = !busy, modifier = Modifier.size(50.dp).clip(CircleShape).background(FlopramPalette.primary)) { Icon(Icons.Filled.Mic, contentDescription = "Record voice note", tint = Color.White) }
            } else {
                IconButton(
                    onClick = {
                        if (sendViewOnce) {
                            val text = draft.trim()
                            if (text.isBlank() || viewOnceBusy) return@IconButton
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
                    enabled = draft.isNotBlank() && !busy && !viewOnceBusy,
                    modifier = Modifier.size(50.dp).clip(CircleShape).background(FlopramPalette.primary)
                ) {
                    if (busy || viewOnceBusy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                    else Icon(Icons.Filled.Send, contentDescription = "Send message", tint = Color.White)
                }
            }
        }
        if (showAttachmentOptions) {
            FlopramSheet(
                onDismissRequest = { showAttachmentOptions = false },
                title = "Share with Flopram",
                subtitle = "Photos are edited before upload. Files go straight to the conversation."
            ) {
                FlopramActionRow("Photo", Icons.Filled.Image, {
                    showAttachmentOptions = false
                    attachmentPicker.launch("image/*")
                }, supporting = "Crop, rotate or flip before sending")
                FlopramActionRow("Video", Icons.Filled.Videocam, {
                    showAttachmentOptions = false
                    attachmentPicker.launch("video/*")
                })
                FlopramActionRow("File", Icons.Filled.InsertDriveFile, {
                    showAttachmentOptions = false
                    attachmentPicker.launch("*/*")
                })
                FlopramActionRow("Voice note", Icons.Filled.Mic, {
                    showAttachmentOptions = false
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) beginVoiceRecording()
                    else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                })
                FlopramActionRow(
                    "View-once",
                    Icons.Filled.Lock,
                    {
                        showAttachmentOptions = false
                        sendViewOnce = !sendViewOnce
                    },
                    supporting = if (sendViewOnce) "On · your next text is hidden until opened" else "Hide your next text until it is opened"
                )
                FlopramActionRow("Location", Icons.Filled.LocationOn, {
                    showAttachmentOptions = false
                    if (
                        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                    ) shareCurrentLocation()
                    else locationPermission.launch(Manifest.permission.ACCESS_FINE_LOCATION)
                }, supporting = "Share your current position")
                FlopramActionRow("Contact", Icons.Filled.Person, {
                    showAttachmentOptions = false
                    showContactSheet = true
                }, supporting = "Send a Flopram contact card")
                FlopramActionRow("Poll", Icons.Filled.BarChart, {
                    showAttachmentOptions = false
                    showPollSheet = true
                }, supporting = "Ask a question and see live votes")
                FlopramActionRow("Payment", Icons.Filled.AccountBalanceWallet, {
                    showAttachmentOptions = false
                    showPaymentSheet = true
                }, supporting = "Send money in this conversation")
                FlopramActionRow("Schedule message", Icons.Filled.Schedule, {
                    showAttachmentOptions = false
                    showScheduleSheet = true
                }, supporting = "Write now, deliver later")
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
                    Text("Choose an emoji", color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.weight(1f))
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
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
        }
    }
    DisposableEffect(player) { onDispose { player.release() } }
    AndroidView(
        modifier = Modifier.widthIn(max = 280.dp).height(210.dp).clip(RoundedCornerShape(12.dp)),
        factory = { viewContext -> PlayerView(viewContext).apply { this.player = player; useController = true } },
        update = { view -> if (view.player !== player) view.player = player }
    )
}

@Composable
private fun HomeScreen(
    account: Account,
    chats: List<NativeChat>,
    statusGroups: List<NativeStatusGroup>,
    callHistory: List<NativeCallRecord>,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onOpenBusinessChat: (String, String, String?) -> Unit,
    onTab: (MainTab) -> Unit,
    onOpenUpdates: () -> Unit,
    onOpenContext: (String) -> Unit,
    onOpenChat: (NativeChat) -> Unit,
    onOpenNewChat: () -> Unit
) {
    val totalUnread = chats.sumOf { it.unreadCount }
    val activeChats = chats.count { it.preview.isNotBlank() && it.preview != "No messages yet" }
    val otherStatuses = statusGroups.filter { !it.isMine }
    val unseenUpdates = otherStatuses.count { !it.allViewed }
    val missedCalls = callHistory.count { !it.outgoing && it.status.equals("missed", true) }
    val headline = when {
        unseenUpdates > 0 -> unseenUpdates.toString() + " new status update" + if (unseenUpdates == 1) "" else "s"
        totalUnread > 0 -> totalUnread.toString() + " unread message" + if (totalUnread == 1) "" else "s"
        else -> "You're all caught up"
    }
    val firstName = account.username.trim().substringBefore(" ").ifBlank { "there" }
    val hour = java.time.LocalTime.now().hour
    val greeting = when {
        hour < 12 -> "Good morning"
        hour < 17 -> "Good afternoon"
        else -> "Good evening"
    }
    val dateLine = java.text.SimpleDateFormat("EEEE d MMMM", java.util.Locale.getDefault())
        .format(java.util.Date())
    var businessCatalogues by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var selectedBusinessCatalogue by remember { mutableStateOf<JSONObject?>(null) }
    val businessPeerIds = remember(chats) { chats.mapNotNull { it.peerId }.toSet() }
    LaunchedEffect(businessPeerIds) {
        if (businessPeerIds.isEmpty()) {
            businessCatalogues = emptyList()
        } else {
            runCatching {
                val response = onSettingsAction("business-search", JSONObject())
                val rows = response.optJSONArray("businesses") ?: JSONArray()
                val matching = (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                    .filter { businessPeerIds.contains(it.optString("userId")) }
                    .take(8)
                val loaded = mutableListOf<JSONObject>()
                matching.forEach { business ->
                    runCatching {
                        val catalogue = onSettingsAction("catalog-public", JSONObject().put("userId", business.optString("userId")))
                        val items = catalogue.optJSONArray("items") ?: JSONArray()
                        if (items.length() > 0) {
                            business.put("_catalogItems", items)
                            loaded.add(business)
                        }
                    }
                }
                businessCatalogues = loaded
            }.onFailure { businessCatalogues = emptyList() }
        }
    }
    val continueChats = remember(chats) {
        chats.filter { it.preview.isNotBlank() && it.preview != "No messages yet" }
            .sortedWith(compareByDescending<NativeChat> { it.unreadCount }.thenByDescending { it.updatedAt })
            .take(4)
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
        if (businessCatalogues.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("BUSINESS CATALOGUES", color = FlopramPalette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                        Spacer(Modifier.weight(1f))
                        Text("From your chats", color = FlopramPalette.textTertiary, fontSize = 11.sp)
                    }
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        businessCatalogues.forEach { business ->
                            val catalogueItems = business.optJSONArray("_catalogItems") ?: JSONArray()
                            val first = catalogueItems.optJSONObject(0)
                            val businessName = business.optString("businessName").ifBlank { business.optString("username", "Business") }
                            Column(
                                Modifier.width(154.dp).clip(RoundedCornerShape(17.dp))
                                    .background(FlopramPalette.elevatedSurface)
                                    .border(1.dp, FlopramPalette.divider, RoundedCornerShape(17.dp))
                                    .clickable { selectedBusinessCatalogue = business }
                            ) {
                                Box(Modifier.fillMaxWidth().height(112.dp).background(FlopramPalette.surface)) {
                                    val imageUrl = first?.optString("imageUrl").orEmpty()
                                    if (imageUrl.isNotBlank() && imageUrl != "null") {
                                        AsyncImage(model = absoluteMediaUrl(imageUrl), contentDescription = first?.optString("name") ?: "Catalogue item", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                    } else {
                                        Icon(Icons.Filled.Storefront, contentDescription = null, tint = FlopramPalette.textTertiary, modifier = Modifier.align(Alignment.Center).size(32.dp))
                                    }
                                    Box(Modifier.align(Alignment.BottomEnd).padding(7.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.65f)).padding(horizontal = 7.dp, vertical = 3.dp)) {
                                        Text("${catalogueItems.length()} items", color = Color.White, fontSize = 9.sp)
                                    }
                                }
                                Column(Modifier.padding(horizontal = 10.dp, vertical = 9.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(businessName, color = FlopramPalette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(first?.optString("name")?.takeIf { it.isNotBlank() && it != "null" } ?: "View catalogue", color = FlopramPalette.textSecondary, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                    HomeAction("Assistant", Icons.Filled.AutoAwesome, Modifier.weight(1f)) { onOpenContext("assistant") }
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
                            StatusAvatar(chat.avatar, chat.title, viewed = true, size = 44)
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
    selectedBusinessCatalogue?.let { business ->
        val catalogueItems = business.optJSONArray("_catalogItems") ?: JSONArray()
        val businessName = business.optString("businessName").ifBlank { business.optString("username", "Business") }
        FlopramSheet(
            onDismissRequest = { selectedBusinessCatalogue = null },
            title = businessName,
            subtitle = business.optString("category").ifBlank { "Business catalogue" }
        ) {
            Column(Modifier.fillMaxWidth().heightIn(max = 520.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (index in 0 until catalogueItems.length()) {
                    val item = catalogueItems.optJSONObject(index) ?: continue
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp)).background(FlopramPalette.surface).padding(9.dp), verticalAlignment = Alignment.CenterVertically) {
                        val imageUrl = item.optString("imageUrl")
                        if (imageUrl.isNotBlank() && imageUrl != "null") {
                            AsyncImage(model = absoluteMediaUrl(imageUrl), contentDescription = item.optString("name"), contentScale = ContentScale.Crop, modifier = Modifier.size(62.dp).clip(RoundedCornerShape(10.dp)))
                        } else {
                            Box(Modifier.size(62.dp).clip(RoundedCornerShape(10.dp)).background(FlopramPalette.elevatedSurface), contentAlignment = Alignment.Center) {
                                Icon(Icons.Filled.Storefront, contentDescription = null, tint = FlopramPalette.textTertiary)
                            }
                        }
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(item.optString("name"), color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(item.optString("description"), color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            val price = item.optString("price").takeIf { it.isNotBlank() && it != "null" }
                            if (price != null) Text(price, color = FlopramPalette.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
                Button(
                    onClick = {
                        val userId = business.optString("userId")
                        val username = business.optString("username").ifBlank { businessName }
                        val avatar = business.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                        selectedBusinessCatalogue = null
                        onOpenBusinessChat(userId, username, avatar)
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = FlopramPillShape
                ) {
                    Icon(Icons.Filled.Chat, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(7.dp))
                    Text("Chat with business")
                }
            }
        }
    }
}
@Composable
private fun HomeMetric(icon: androidx.compose.ui.graphics.vector.ImageVector, value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(20.dp))
        Text(value, color = FlopramPalette.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text(label, color = FlopramPalette.textSecondary, fontSize = 10.sp)
    }
}

@Composable
private fun HomeAction(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(20.dp))
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(20.dp))
            .clickable(onClick = onClick).padding(vertical = 14.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(Modifier.size(44.dp).clip(RoundedCornerShape(15.dp)).background(FlopramPalette.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = FlopramPalette.primary, modifier = Modifier.size(23.dp))
        }
        Spacer(Modifier.height(8.dp))
        Text(label, color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun BusinessDiscoveryScreen(onSettingsAction: suspend (String, JSONObject) -> JSONObject, onOpenChat: (String, String, String?) -> Unit) {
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
            categories = List(arr.length()) { arr.optString(it) }.filter { it.isNotBlank() }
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
            Text("Discover businesses", color = FlopramPalette.textPrimary, fontSize = 25.sp, fontWeight = FontWeight.SemiBold)
            Text("Find businesses on Flopram by name or category.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
            OutlinedTextField(value = query, onValueChange = { query = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Search businesses") })
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                FilterChip(selected = category.isBlank(), onClick = { category = "" }, label = { Text("All") })
                categories.forEach { item -> FilterChip(selected = category == item, onClick = { category = if (category == item) "" else item }, label = { Text(item) }) }
            }
        }
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
        error?.let { Text(it, color = FlopramPalette.danger, modifier = Modifier.padding(16.dp)) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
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
            val location = business.optString("location")
            if (location.isNotBlank()) {
                FlopramActionRow("Location", Icons.Filled.Place, {}, supporting = location, enabled = false)
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = {
                        val id = business.optString("userId")
                        val username = business.optString("username").ifBlank { name }
                        val avatar = business.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                        selected = null
                        onOpenChat(id, username, avatar)
                    },
                    modifier = Modifier.weight(1f),
                    shape = FlopramPillShape,
                    colors = ButtonDefaults.buttonColors(containerColor = FlopramPalette.primary, contentColor = Color.White)
                ) {
                    Icon(Icons.Filled.Chat, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(7.dp))
                    Text("Message business", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
@Composable
private fun ChatsScreen(
    chats: List<NativeChat>,
    statusGroups: List<NativeStatusGroup>,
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
    var showSearchControls by remember { mutableStateOf(true) }
    LaunchedEffect(chatListState) {
        var previousPosition = 0
        snapshotFlow { chatListState.firstVisibleItemIndex * 10000 + chatListState.firstVisibleItemScrollOffset }
            .collect { position ->
                if (position > previousPosition + 2) showSearchControls = false
                else if (position < previousPosition - 2) showSearchControls = true
                previousPosition = position
            }
    }
    LaunchedEffect(newChatRequest) {
        if (newChatRequest > 0) openNewChat()
    }
    Column(Modifier.fillMaxSize()) {
        if (showSearchControls) {
            Row(Modifier.padding(horizontal = 22.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = query, onValueChange = onQuery, modifier = Modifier.weight(1f),
                    placeholder = { Text("Search anything…", color = FlopramPalette.textSecondary) },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                    singleLine = true, shape = RoundedCornerShape(22.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                        focusedBorderColor = FlopramPalette.primary, unfocusedBorderColor = FlopramPalette.divider,
                        cursorColor = FlopramPalette.accent
                    )
                )
                IconButton(onClick = { openNewChat() }, modifier = Modifier.size(42.dp).clip(CircleShape).background(FlopramPalette.primary)) {
                    Icon(Icons.Filled.Edit, contentDescription = "New chat", tint = Color.White, modifier = Modifier.size(19.dp))
                }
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
        chatError?.let {
            Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp))
        }
        val activeChats = chats.filter { it.unreadCount > 0 && !it.isMuted }
        val settledChats = chats.filterNot { it.unreadCount > 0 && !it.isMuted }
        if (chats.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Filled.ChatBubbleOutline, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(42.dp))
                    Spacer(Modifier.height(12.dp))
                    Text("No conversations found", color = FlopramPalette.textPrimary, fontSize = 18.sp)
                    Text(
                        when (filter) {
                            "Archived" -> "Archived conversations will appear here."
                            "Unread" -> "You are all caught up."
                            else -> "Start a chat to see it here."
                        },
                        color = FlopramPalette.textSecondary,
                        fontSize = 13.sp
                    )
                }
            }
        } else {
            LazyColumn(state = chatListState, contentPadding = PaddingValues(start = 18.dp, end = 18.dp, bottom = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (activeChats.isNotEmpty()) {
                    item { FlopramSectionLabel("Active now", Modifier.padding(horizontal = 6.dp, vertical = 4.dp)) }
                    items(activeChats, key = { it.id }) { chat ->
                        ChatListRow(
                            chat,
                            hasStatus = statusGroups.any { !it.isMine && it.userId == chat.peerId && it.statuses.isNotEmpty() },
                            onClick = { onOpenChat(chat) },
                            onLongClick = { actionChat = chat; actionError = null }
                        )
                    }
                }
                if (settledChats.isNotEmpty()) {
                    item { FlopramSectionLabel(if (activeChats.isEmpty()) "Recent" else "Earlier", Modifier.padding(horizontal = 6.dp, vertical = 4.dp)) }
                    items(settledChats, key = { it.id }) { chat ->
                        ChatListRow(
                            chat,
                            hasStatus = statusGroups.any { !it.isMine && it.userId == chat.peerId && it.statuses.isNotEmpty() },
                            onClick = { onOpenChat(chat) },
                            onLongClick = { actionChat = chat; actionError = null }
                        )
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
                message = if (action == "clear") "This removes the messages from this conversation for you." else "This removes this conversation from your chat list.",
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
            normalized.isBlank() || it.optString("username").contains(normalized, true)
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
                shape = RoundedCornerShape(22.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = FlopramPalette.textPrimary,
                    unfocusedTextColor = FlopramPalette.textPrimary,
                    focusedBorderColor = FlopramPalette.primary,
                    unfocusedBorderColor = FlopramPalette.divider
                )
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
                    Button(
                        onClick = {
                            showNewChat = false
                            onCreateGroupChat(groupName.trim(), selectedUsers.toList())
                            groupName = ""
                            selectedUsers = emptySet()
                            groupMode = false
                        },
                        enabled = groupName.trim().isNotBlank() && selectedUsers.isNotEmpty(),
                        shape = FlopramPillShape,
                        colors = ButtonDefaults.buttonColors(containerColor = FlopramPalette.primary, contentColor = Color.White)
                    ) {
                        Text("Create group", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatListRow(
    chat: NativeChat,
    hasStatus: Boolean = false,
    onClick: () -> Unit,
    onLongClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp))
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(20.dp))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(contentAlignment = Alignment.BottomEnd) {
            if (hasStatus) {
                Box(
                    Modifier.size(54.dp).clip(CircleShape)
                        .border(2.dp, FlopramPalette.accent, CircleShape).padding(3.dp)
                ) {
                    FlopramAvatar(chat.avatar, chat.title, 48.dp)
                }
            } else {
                FlopramAvatar(chat.avatar, chat.title, 48.dp)
            }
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
        Text("Saved messages", color = FlopramPalette.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp))
        Text("Messages you starred, across every conversation.", color = FlopramPalette.textSecondary, fontSize = 12.sp, modifier = Modifier.padding(bottom = 10.dp))
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
        error?.let {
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

@Composable
private fun SpacesScreen(onSelect: (String) -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(horizontal = 22.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Explore", color = FlopramPalette.textPrimary, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text("Discover what is happening across Flopram.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
        SpaceEntry("Updates", "Status from people you follow", Icons.Filled.Circle) { onSelect("updates") }
        SpaceEntry("Channels", "Follow creators and discover posts", Icons.Filled.ViewColumn) { onSelect("channels") }
        SpaceEntry("Communities", "Groups built around shared interests", Icons.Filled.Groups) { onSelect("communities") }
        SpaceEntry("AI tools", "Smart assistance, writing and translation", Icons.Filled.AutoAwesome) { onSelect("ai") }
        SpaceEntry("Business discovery", "Explore businesses and their catalogues", Icons.Filled.Storefront) { onSelect("businesses") }
    }
}

@Composable
private fun SpaceEntry(
    title: String,
    subtitle: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(FlopramPalette.surface)
            .clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(FlopramPalette.elevatedSurface),
            contentAlignment = Alignment.Center
        ) { Icon(icon, contentDescription = null, tint = FlopramPalette.accent) }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = FlopramPalette.textSecondary, fontSize = 12.sp)
        }
        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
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
    onCreateStatus: (String, String, Uri?) -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit
) {
    val mine = groups.firstOrNull { it.isMine }
    val others = groups.filterNot { it.isMine }
    var section by remember { mutableStateOf("recent") }
    var showComposer by remember { mutableStateOf(false) }
    var viewerUserId by remember { mutableStateOf<String?>(null) }
    var viewerGroupChatId by remember { mutableStateOf<String?>(null) }
    var viewerIndex by remember { mutableStateOf(0) }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("recent" to "Recent", "groups" to "Groups").forEach { (key, label) ->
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
        if ((section == "recent" && loading) || (section == "groups" && groupLoading)) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().padding(start = 22.dp, end = 22.dp, top = 6.dp),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
        }
        val activeError = if (section == "groups") groupError else error
        activeError?.let {
            Text(
                it,
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 6.dp)
            )
        }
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
                        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = FlopramPalette.textSecondary)
                    }
                }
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

    if (showComposer) {
        StatusComposerDialog(
            onDismiss = { showComposer = false },
            onCreate = { text, background, media ->
                onCreateStatus(text, background, media)
                showComposer = false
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
            allUserGroups = others,
            startIndex = viewerIndex,
            currentUserId = account.id,
            onNavigateUserStatus = { userId, startAt ->
                viewerUserId = userId
                viewerGroupChatId = null
                viewerIndex = startAt
            },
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
            onReplyToStatus = onReplyToStatus
        )
    }
}

@Composable
private fun StatusComposerDialog(
    onDismiss: () -> Unit,
    onCreate: (String, String, Uri?) -> Unit
) {
    var text by remember { mutableStateOf("") }
    var background by remember { mutableStateOf(StatusColors.first()) }
    var media by remember { mutableStateOf<Uri?>(null) }
    var multipleMedia by remember { mutableStateOf<List<Uri>>(emptyList()) }
    var editingMedia by remember { mutableStateOf<Uri?>(null) }
    var editingVideo by remember { mutableStateOf<Uri?>(null) }
    val context = LocalContext.current
    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { picked ->
        if (picked.isNotEmpty()) {
            if (picked.size == 1) {
                multipleMedia = emptyList()
                val uri = picked.first()
                val mime = context.contentResolver.getType(uri)
                when {
                    mime?.startsWith("image/") == true -> editingMedia = uri
                    mime?.startsWith("video/") == true -> editingVideo = uri
                    else -> media = uri
                }
            } else {
                // Multi-item publishing sends each selected asset as its own
                // status. Editing remains available for single-item posts.
                media = null
                multipleMedia = picked
            }
        }
    }
    val canShare = text.isNotBlank() || media != null || multipleMedia.isNotEmpty()

    FlopramDialog(
        title = "New status",
        onDismissRequest = onDismiss,
        confirmLabel = "Share",
        onConfirm = {
            if (multipleMedia.isNotEmpty()) {
                multipleMedia.forEach { uri -> onCreate(text.trim(), background, uri) }
            } else {
                onCreate(text.trim(), background, media)
            }
        },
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
                shape = RoundedCornerShape(16.dp)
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
                Text(
                    when {
                        multipleMedia.isNotEmpty() -> "${multipleMedia.size} files selected"
                        media != null || editingMedia != null || editingVideo != null -> "Media selected"
                        else -> "Add photos or videos"
                    }
                )
            }
            if (media != null || multipleMedia.isNotEmpty()) {
                TextButton(onClick = { media = null; multipleMedia = emptyList() }) { Text("Remove attachment") }
            }
            Text(
                "Photos are edited before upload. Statuses are visible to people on Flopram and disappear after 24 hours.",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp
            )
        }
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
    allUserGroups: List<NativeStatusGroup>,
    startIndex: Int,
    currentUserId: String,
    onNavigateUserStatus: (String, Int) -> Unit,
    onClose: () -> Unit,
    onViewStatus: (String) -> Unit,
    onLikeStatus: (String) -> Unit,
    onDeleteStatus: (String) -> Unit,
    onDeleteGroupStatus: (String) -> Unit,
    onReplyToStatus: (String, String, String) -> Unit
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
    var showLikeBurst by remember { mutableStateOf(false) }
    LaunchedEffect(showLikeBurst) {
        if (showLikeBurst) {
            delay(850)
            showLikeBurst = false
        }
    }
    val safeIndex = index.coerceIn(0, group.statuses.lastIndex)
    val status = group.statuses[safeIndex]
    val authorId = status.authorId.takeIf { it.isNotBlank() } ?: group.userId
    val authorName = status.authorName.takeIf { it.isNotBlank() } ?: group.username
    val authorAvatar = if (isGroupFeed) status.authorAvatar else group.avatar
    val isOwnStatus = (isGroupFeed && status.authorId.isNotBlank() && status.authorId == currentUserId) ||
        (!isGroupFeed && group.isMine)
    val paused = confirmDelete || showViewers || showLikers || replyText.isNotBlank()
    val context = LocalContext.current
    val sendReply: () -> Unit = {
        val text = replyText.trim()
        if (text.isNotEmpty()) {
            onReplyToStatus(authorId, status.id, text)
            // Keep the viewer open so the user can continue through the remaining
            // updates without reopening the status sequence.
            replyText = ""
        }
    }

    LaunchedEffect(group.groupChatId, group.userId, safeIndex, paused) {
        if (paused) return@LaunchedEffect
        // Personal statuses have a view endpoint; group statuses do not.
        if (!isGroupFeed) onViewStatus(status.id)
        // Photo/text updates advance after a short reading window. Videos
        // remain visible until playback completes or the viewer taps forward.
        if (status.mediaType != "video") {
            delay(6000)
            if (safeIndex < group.statuses.lastIndex) index = safeIndex + 1 else onClose()
        }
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
        Box(
            Modifier.fillMaxSize()
                .background(statusBackgroundColor(status.backgroundColor))
                .pointerInput(safeIndex) {
                    var horizontalDistance = 0f
                    detectHorizontalDragGestures(
                        onHorizontalDrag = { change, dragAmount ->
                            change.consume()
                            horizontalDistance += dragAmount
                        },
                        onDragEnd = {
                            if (kotlin.math.abs(horizontalDistance) > 72f) {
                                if (!isGroupFeed) {
                                    val userIndex = allUserGroups.indexOfFirst { it.userId == group.userId }
                                    when {
                                        horizontalDistance < 0f && safeIndex < group.statuses.lastIndex -> index = safeIndex + 1
                                        horizontalDistance < 0f && userIndex >= 0 && userIndex < allUserGroups.lastIndex -> {
                                            onNavigateUserStatus(allUserGroups[userIndex + 1].userId, 0)
                                        }
                                        horizontalDistance > 0f && safeIndex > 0 -> index = safeIndex - 1
                                        horizontalDistance > 0f && userIndex > 0 -> {
                                            val previous = allUserGroups[userIndex - 1]
                                            onNavigateUserStatus(previous.userId, previous.statuses.lastIndex.coerceAtLeast(0))
                                        }
                                    }
                                } else {
                                    when {
                                        horizontalDistance < 0f && safeIndex < group.statuses.lastIndex -> index = safeIndex + 1
                                        horizontalDistance > 0f && safeIndex > 0 -> index = safeIndex - 1
                                    }
                                }
                            }
                            horizontalDistance = 0f
                        }
                    )
                }
                .pointerInput(safeIndex) {
                    detectTapGestures { position ->
                        val width = size.width.toFloat().coerceAtLeast(1f)
                        when {
                            position.x >= width * 0.62f && safeIndex < group.statuses.lastIndex -> index = safeIndex + 1
                            position.x <= width * 0.38f && safeIndex > 0 -> index = safeIndex - 1
                        }
                    }
                }
        ) {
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
            if (showLikeBurst) {
                Text(
                    "♥",
                    color = Color(0xFFFF4F78),
                    fontSize = 82.sp,
                    fontWeight = FontWeight.Black,
                    modifier = Modifier.align(Alignment.Center)
                )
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
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    group.statuses.forEachIndexed { segment, _ ->
                        Box(
                            Modifier.weight(1f).height(3.dp).clip(CircleShape)
                                .background(Color.White.copy(alpha = if (segment <= safeIndex) 0.95f else 0.28f))
                        )
                    }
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
                                if (isGroupFeed) " · " + (group.title?.takeIf { it.isNotBlank() } ?: "Group") else "",
                            color = Color.White.copy(alpha = 0.7f),
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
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
                            Text(
                                "Posted to " + (group.title?.takeIf { it.isNotBlank() } ?: "group"),
                                color = Color.White.copy(alpha = 0.75f),
                                fontSize = 12.sp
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
                        if (!isGroupFeed) {
                            IconButton(
                                onClick = {
                                    if (!status.liked) showLikeBurst = true
                                    onLikeStatus(status.id)
                                },
                                modifier = Modifier.size(40.dp).clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.1f))
                            ) {
                                Icon(
                                    if (status.liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                                    contentDescription = if (status.liked) "Unlike status" else "Like status",
                                    tint = if (status.liked) FlopramPalette.danger else Color.White,
                                    modifier = Modifier.size(19.dp)
                                )
                            }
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
    onSaveChannel: suspend (String?, String, String, Uri?) -> Unit
) {
    var selected by remember { mutableStateOf("Following") }
    var query by remember { mutableStateOf("") }
    var showCreate by remember { mutableStateOf(false) }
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
    Column(Modifier.fillMaxSize()) {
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
        error?.let {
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
        error?.let {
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
        error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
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
                            .background(Color(0xFF111827)).padding(16.dp),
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
                            .background(Color(0xFF111827)).padding(16.dp),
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
                        .background(Color(0xFF111827)).padding(14.dp),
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
                                .background(Color(0xFF111827)).padding(12.dp),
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

        error?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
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
                Text("Flopram AI", color = FlopramPalette.textPrimary, fontSize = 25.sp, fontWeight = FontWeight.Bold)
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
                    .background(Color(0xFF111827)).padding(16.dp),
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
        error?.let { messageText ->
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
                        .background(Color(0xFF111827)).padding(14.dp),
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
                        .background(Color(0xFF111827)).padding(16.dp),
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
                        .background(Color(0xFF111827)).padding(16.dp),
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
    onUpdateCommunity: suspend (String, String, String, Uri?) -> JSONObject
) {
    val scope = rememberCoroutineScope()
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
                val response = onAction("communities-list", JSONObject())
                joined = jsonArrayToList(response.optJSONArray("joined"))
                discoverable = jsonArrayToList(response.optJSONArray("discoverable"))
            } catch (e: Exception) {
                error = e.message ?: "Communities could not be loaded."
            } finally {
                loading = false
            }
        }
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
                    Text("Communities", color = FlopramPalette.textPrimary, fontSize = 25.sp, fontWeight = FontWeight.Bold)
                    Text("Find people and groups around shared interests.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
            }
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(24.dp),
                placeholder = { Text("Search communities", color = FlopramPalette.textSecondary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) }
            )
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                FilterChip(selected = showJoined, onClick = { showJoined = true }, label = { Text("Joined · " + joined.size) })
                FilterChip(selected = !showJoined, onClick = { showJoined = false }, label = { Text("Discover · " + discoverable.size) })
                Spacer(Modifier.weight(1f))
                Button(onClick = { creating = true }) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Create")
                }
            }
            error?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
            info?.let { Text(it, color = FlopramPalette.success, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }

            if (loading && filtered.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FlopramPalette.primary)
                }
            } else if (filtered.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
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
            }
            error?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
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
                                    .background(Color(0xFF111827))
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
                                    .background(Color(0xFF111827))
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
    statusGroups: List<NativeStatusGroup>,
    myChannels: List<NativeChannel>,
    onSignOut: () -> Unit,
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onUploadAvatar: suspend (Uri) -> Unit,
    onOpenGhostMode: () -> Unit,
    onOpenTab: (MainTab) -> Unit
) {
    var search by remember { mutableStateOf("") }
    var activeSection by remember { mutableStateOf<String?>(null) }
    val context = LocalContext.current
    val profilePosts = statusGroups.firstOrNull { it.isMine }?.statuses?.size ?: 0
    val profileFollowers = myChannels.filter { it.isOwner }.sumOf { it.followerCount }
    val profileFollowing = myChannels.count { it.isFollowing && !it.isOwner }
    val sections = remember {
        listOf(
            SettingsSectionItem("Account", "Profile, name, phone", Icons.Filled.Person, Color(0xFF75D3FF)),
            SettingsSectionItem("Privacy & Security", "Visibility and locks", Icons.Filled.Shield, Color(0xFFC8A8FF)),
            SettingsSectionItem("Notifications", "Banners and sounds", Icons.Filled.Notifications, Color(0xFFFFD64A)),
            SettingsSectionItem("App updates", "Automatic checks and release alerts", Icons.Filled.SystemUpdate, Color(0xFF55DCEB)),
            SettingsSectionItem("Appearance", "Theme and style", Icons.Filled.Palette, Color(0xFFFF9BCB)),
            SettingsSectionItem("Data & Storage", "Usage and space", Icons.Filled.Storage, Color(0xFF55DCEB)),
            SettingsSectionItem("Calls", "Ringtone and IP", Icons.Filled.Call, Color(0xFF6BE2B9)),
            SettingsSectionItem("AI", "Smart replies, translate", Icons.Filled.AutoAwesome, Color(0xFF75D3FF)),
            SettingsSectionItem("Payments", "Balance and history", Icons.Filled.CreditCard, Color(0xFFFFD64A)),
            SettingsSectionItem("Advanced & Diagnostics", "Labs and build details", Icons.Filled.DeveloperMode, Color(0xFFC8A8FF)),
            SettingsSectionItem("Help & Support", "Help and feedback", Icons.Filled.HelpOutline, Color(0xFFB9C3D1))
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
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color(0xFF111827))
                    .padding(16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FlopramAvatar(account.avatar, account.username, size = 58.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(account.username.ifBlank { "Your profile" }, color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    Text(account.customStatus?.takeIf { it.isNotBlank() } ?: account.email, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                TextButton(onClick = { activeSection = "Account" }) {
                    Text("Edit", color = FlopramPalette.accent)
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf("Posts" to profilePosts, "Followers" to profileFollowers, "Following" to profileFollowing).forEach { (label, count) ->
                    Column(
                        Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                            .background(Color(0xFF111827)).padding(vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(count.toString(), color = FlopramPalette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Text(label, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                    }
                }
            }
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp),
                singleLine = true,
                shape = RoundedCornerShape(32.dp),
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
                                    if (item.title == "Payments") onOpenTab(MainTab.PAYMENTS)
                                    else activeSection = item.title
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
                    Spacer(Modifier.height(18.dp))
                    OutlinedButton(
                        onClick = onSignOut,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp)
                    ) {
                        Text("Sign out", color = FlopramPalette.textPrimary)
                    }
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
            onBack = { activeSection = null },
            onOpenGhostMode = onOpenGhostMode
        )
    } else if (activeSection != "Notifications") {
        SettingsDetailScreen(
            section = activeSection!!,
            account = account,
            cacheUsage = cacheUsage,
            onBack = { activeSection = null },
            onUpdatePrivacy = onUpdatePrivacy,
            onSettingsAction = onSettingsAction,
            onUploadAvatar = onUploadAvatar
        )
    }

    if (activeSection == "Notifications") {
        NotificationSettingsDialog(onDismiss = { activeSection = null })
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
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onBack,
                modifier = Modifier.size(42.dp).clip(CircleShape)
                    .background(Color(0xFF171C2B))
                    .border(1.dp, Color(0x2FFFFFFF), CircleShape)
            ) {
                Icon(Icons.Filled.ChevronLeft, contentDescription = "Back to Settings", tint = FlopramPalette.textPrimary)
            }
            Spacer(Modifier.width(12.dp))
            Text("Advanced & Diagnostics", color = FlopramPalette.textPrimary, fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
        }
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
                        .background(Color(0xFF111827))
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
                Text("DIAGNOSTICS", color = FlopramPalette.textSecondary, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.8.sp)
            }
            item {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                        .background(Color(0xFF111827)).padding(16.dp),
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
    onBack: () -> Unit,
    onUpdatePrivacy: (JSONObject) -> Unit,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onUploadAvatar: suspend (Uri) -> Unit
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
    var storageInfo by remember(account.id) { mutableStateOf<JSONObject?>(null) }
    var storageBusy by remember { mutableStateOf(false) }
    var storageError by remember { mutableStateOf<String?>(null) }
    var callNotifications by remember(context) { mutableStateOf(NotificationPreferences.callsEnabled(context)) }
    var callRingtone by remember(context) { mutableStateOf(NotificationPreferences.ringtoneEnabled(context)) }
    var callVibration by remember(context) { mutableStateOf(NotificationPreferences.vibrationEnabled(context)) }
    var autoUpdatesEnabled by remember(context) { mutableStateOf(NativeUpdatePreferences.automaticChecks(context)) }
    var updateNotificationsEnabled by remember(context) { mutableStateOf(NativeUpdatePreferences.notificationsEnabled(context)) }
    var linkPreviewsDisabled by remember(account.id) { mutableStateOf(account.linkPreviewsDisabled) }
    var avatarEditorUri by remember { mutableStateOf<Uri?>(null) }
    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) avatarEditorUri = picked
    }

    LaunchedEffect(section, account.id) {
        if (section == "Data & Storage") {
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
    }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(
                onClick = onBack,
                modifier = Modifier.size(42.dp).clip(CircleShape)
                    .background(Color(0xFF171C2B))
                    .border(1.dp, Color(0x2FFFFFFF), CircleShape)
            ) {
                Icon(Icons.Filled.ChevronLeft, contentDescription = "Back to Settings", tint = FlopramPalette.textPrimary)
            }
            Spacer(Modifier.width(12.dp))
            Text(section, color = FlopramPalette.textPrimary, fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
        }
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
                                .background(Color(0xFF111827)).padding(20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            StatusAvatar(account.avatar, account.username, viewed = true, size = 88)
                            Spacer(Modifier.height(12.dp))
                            Text(account.username, color = FlopramPalette.textPrimary, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                            Text(account.email, color = FlopramPalette.textSecondary, fontSize = 14.sp)
                            Text(account.phone ?: "No phone number added", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            Spacer(Modifier.height(10.dp))
                            OutlinedButton(
                                onClick = { avatarPicker.launch("image/*") },
                                enabled = !accountBusy,
                                shape = FlopramPillShape
                            ) {
                                Icon(Icons.Filled.Edit, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(7.dp))
                                Text(if (accountBusy) "Uploading…" else "Change profile photo")
                            }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFF111827)).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Custom status", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            OutlinedTextField(
                                value = accountStatusDraft,
                                onValueChange = { if (it.length <= 100) accountStatusDraft = it },
                                modifier = Modifier.fillMaxWidth(),
                                label = { Text("What's happening?") },
                                supportingText = { Text("${accountStatusDraft.length}/100") },
                                singleLine = true
                            )
                            Button(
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
                            ) { Text("Save status") }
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
                                .background(Color(0xFF111827)).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Two-step verification", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            if (twoFactorEnabled) {
                                Text("Enabled", color = FlopramPalette.success, fontSize = 13.sp)
                                OutlinedButton(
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
                                ) { Text("Disable two-step verification") }
                            } else {
                                Text("Add a six-digit PIN and an optional recovery email.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                                OutlinedTextField(
                                    value = twoFactorPin,
                                    onValueChange = { value -> twoFactorPin = value.filter(Char::isDigit).take(6) },
                                    label = { Text("Six-digit PIN") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = twoFactorRecoveryEmail,
                                    onValueChange = { twoFactorRecoveryEmail = it.take(254) },
                                    label = { Text("Recovery email (optional)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Button(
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
                                ) { Text("Enable two-step verification") }
                            }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFF111827)).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text("Phone number", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text(account.phone ?: "No phone number added", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            OutlinedTextField(
                                value = accountPhoneDraft,
                                onValueChange = { accountPhoneDraft = it.take(32) },
                                label = { Text("New phone number") },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Button(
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
                            ) { Text("Save phone number") }
                        }
                    }
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFF111827)).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text("Request account information", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                            Text("Create a JSON report of your account details and activity counts.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            OutlinedButton(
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
                            ) { Text("Create account report") }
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
                "App updates" -> {
                    item {
                        NativeUpdateCard()
                    }
                    item {
                        SettingsSwitchRow(
                            "Automatic updates",
                            "Check for new Flopram versions automatically every 12 hours when connected",
                            autoUpdatesEnabled
                        ) { enabled ->
                            autoUpdatesEnabled = enabled
                            NativeUpdatePreferences.setAutomaticChecks(context, enabled)
                        }
                    }
                    item {
                        SettingsSwitchRow(
                            "Update notifications",
                            "Notify this phone when a newer version or release is available",
                            updateNotificationsEnabled
                        ) { enabled ->
                            updateNotificationsEnabled = enabled
                            NativeUpdatePreferences.setNotificationsEnabled(context, enabled)
                        }
                    }
                    item {
                        SettingsInfoCard(
                            "Installing updates",
                            "Flopram can check for updates automatically and alert you when one is available. Android requires you to approve installation of each downloaded APK."
                        )
                    }
                }
                "Appearance" -> item {
                    var selectedAccent by remember { mutableStateOf(NativeAppearancePreferences.selectedAccent(context)) }
                    var selectedLauncherIcon by remember { mutableStateOf(NativeLauncherIconPreferences.selected(context)) }
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                            .background(Color(0xFF111827)).padding(16.dp),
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
                                            .onSuccess { selectedLauncherIcon = choice.id }
                                    }.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(Color(0xFF071426)), contentAlignment = Alignment.Center) {
                                    when (choice.id) {
                                        "calculator" -> Icon(Icons.Filled.Calculate, contentDescription = null, tint = FlopramPalette.accent)
                                        "weather" -> Icon(Icons.Filled.Cloud, contentDescription = null, tint = FlopramPalette.accent)
                                        "notes" -> Icon(Icons.Filled.Description, contentDescription = null, tint = FlopramPalette.accent)
                                        "night" -> Icon(Icons.Filled.DarkMode, contentDescription = null, tint = FlopramPalette.accent)
                                        else -> Text("F", color = FlopramPalette.accent, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
                                    }
                                }
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(choice.label, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(choice.description, color = FlopramPalette.textSecondary, fontSize = 10.sp)
                                }
                                RadioButton(selected = selectedLauncherIcon == choice.id, onClick = {
                                    runCatching { NativeLauncherIconPreferences.select(context, choice.id) }
                                        .onSuccess { selectedLauncherIcon = choice.id }
                                })
                            }
                        }
                    }
                    SettingsInfoCard(
                        "App theme",
                        "This native build currently follows Flopram's original dark navy theme. Light mode has not yet been ported, so it is not offered as a non-working switch."
                    )
                    SettingsInfoCard(
                        "Language",
                        "The native interface is currently available in English. Additional language packs have not yet been ported."
                    )
                }
                "Data & Storage" -> {
                    item {
                        Column(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFF111827)).padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Media storage", color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                TextButton(
                                    enabled = !storageBusy,
                                    onClick = {
                                        scope.launch {
                                            storageBusy = true
                                            storageError = null
                                            try {
                                                storageInfo = onSettingsAction("storage", JSONObject())
                                            } catch (e: Exception) {
                                                storageError = e.message ?: "Storage usage could not be refreshed."
                                            } finally { storageBusy = false }
                                        }
                                    }
                                ) { Text(if (storageBusy) "Loading…" else "Refresh") }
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
                        OutlinedButton(
                            onClick = { NativeCallRingtonePreview.play(context) },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Filled.MusicNote, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Test ringtone")
                        }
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
                "AI" -> item {
                    SettingsInfoCard(
                        "Flopram AI",
                        "Smart replies are available from a conversation's options menu. AI tools open from Home and cover smart replies, message analysis and translation through the signed-in Flopram AI endpoints."
                    )
                }
                "Payments" -> item {
                    SettingsInfoCard(
                        "Payments",
                        "Balance and payment history are not available in the current native client yet. No sample balance is shown."
                    )
                }
                "Help & Support" -> {
                    item {
                        SettingsInfoCard("Help centre", "Visit help.flopram.com for support information.")
                    }
                    item {
                        Button(
                            onClick = {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://help.flopram.com"))
                                runCatching { context.startActivity(intent) }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Open help centre") }
                    }
                    item {
                        OutlinedButton(
                            onClick = {
                                val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@flopram.com"))
                                runCatching { context.startActivity(intent) }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Email support") }
                    }
                }
                else -> item { SettingsInfoCard(section, "This section is not available in the current native build yet.") }
            }
        }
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
                    .background(Color(0xFF111827)).padding(14.dp),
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
                .background(Color(0xFF111827)).padding(14.dp),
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
                .background(Color(0xFF111827)).padding(14.dp),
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
                .background(Color(0xFF111827)).padding(14.dp),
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
        error?.let { Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp) }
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
            .background(Color(0xFF111827)).padding(16.dp),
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
            .background(Color(0xFF111827)).padding(17.dp),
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
            .background(Color(0xFF111827)).clickable { onCheckedChange(!checked) }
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
    account: Account,
    chats: List<NativeChat>,
    statusGroups: List<NativeStatusGroup>,
    callHistory: List<NativeCallRecord>,
    onSelect: (MainTab) -> Unit
) {
    val unreadChats = chats.sumOf { it.unreadCount }.coerceAtLeast(0)
    val unseenStatuses = statusGroups.count { !it.isMine && !it.allViewed }
    val missedCalls = callHistory.count { !it.outgoing && it.status.equals("missed", true) }
    val selectedTab = when (tab) {
        MainTab.HOME -> MainTab.HOME
        MainTab.UPDATES, MainTab.CHANNELS -> MainTab.UPDATES
        MainTab.COMMUNITIES -> MainTab.COMMUNITIES
        MainTab.CALLS -> MainTab.CALLS
        MainTab.AI, MainTab.BUSINESSES, MainTab.SAVED, MainTab.FILES,
        MainTab.PAYMENTS, MainTab.ORDERS, MainTab.FOLDERS, MainTab.GHOST -> MainTab.SPACES
        else -> tab
    }
    val destinations = listOf(
        MainTab.CHATS, MainTab.UPDATES, MainTab.CALLS,
        MainTab.COMMUNITIES, MainTab.SPACES, MainTab.YOU
    )
    Row(
        Modifier.fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 7.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(
                Brush.linearGradient(
                    listOf(Color(0xF5161B2B), Color(0xF20A0D17), Color(0xF51B1530))
                )
            )
            .border(1.dp, Color.White.copy(alpha = 0.10f), RoundedCornerShape(28.dp))
            .padding(horizontal = 5.dp, vertical = 7.dp),
        horizontalArrangement = Arrangement.SpaceEvenly,
        verticalAlignment = Alignment.CenterVertically
    ) {
        destinations.forEach { destination ->
            val selected = selectedTab == destination
            val label = when (destination) {
                MainTab.CHATS -> "Chats"
                MainTab.UPDATES -> "Updates"
                MainTab.CALLS -> "Calls"
                MainTab.COMMUNITIES -> "Community"
                MainTab.SPACES -> "Explore"
                else -> "You"
            }
            val count = when (destination) {
                MainTab.CHATS -> unreadChats
                MainTab.UPDATES -> unseenStatuses
                MainTab.CALLS -> missedCalls
                else -> 0
            }
            Column(
                Modifier.weight(1f)
                    .clip(RoundedCornerShape(18.dp))
                    .clickable { onSelect(destination) }
                    .padding(horizontal = 1.dp, vertical = 2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Box(
                    Modifier.size(width = 48.dp, height = 34.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(
                            if (selected) Brush.linearGradient(
                                listOf(Color(0xFF3478F6).copy(alpha = 0.28f), Color(0xFF7656E8).copy(alpha = 0.22f))
                            ) else Brush.linearGradient(listOf(Color.Transparent, Color.Transparent))
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    if (destination == MainTab.YOU && !account.avatar.isNullOrBlank()) {
                        AsyncImage(
                            model = absoluteMediaUrl(account.avatar),
                            contentDescription = "Your profile",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(25.dp).clip(CircleShape)
                                .border(
                                    if (selected) 2.dp else 1.dp,
                                    if (selected) FlopramPalette.primary else Color.White.copy(alpha = 0.22f),
                                    CircleShape
                                )
                        )
                    } else {
                        val icon = when (destination) {
                            MainTab.CHATS -> if (selected) Icons.Filled.ChatBubble else Icons.Outlined.ChatBubbleOutline
                            MainTab.UPDATES -> Icons.Filled.Circle
                            MainTab.CALLS -> Icons.Filled.Call
                            MainTab.COMMUNITIES -> Icons.Filled.Groups
                            MainTab.SPACES -> Icons.Filled.GridView
                            else -> if (selected) Icons.Filled.Person else Icons.Outlined.PersonOutline
                        }
                        Icon(
                            icon,
                            contentDescription = label,
                            tint = if (selected) Color(0xFF70A5FF) else Color(0xFF9BA4B5),
                            modifier = Modifier.size(22.dp)
                        )
                    }
                    if (count > 0) {
                        Badge(
                            modifier = Modifier.align(Alignment.TopEnd).offset(x = 1.dp, y = (-2).dp),
                            containerColor = if (destination == MainTab.CALLS) Color(0xFFFF5268) else Color(0xFF3478F6),
                            contentColor = Color.White
                        ) {
                            Text(if (count > 99) "99+" else count.toString(), fontSize = 8.sp)
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    label,
                    color = if (selected) Color(0xFFEAF1FF) else Color(0xFF929AAA),
                    fontSize = 9.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false
                )
                Spacer(Modifier.height(3.dp))
                Box(
                    Modifier.width(if (selected) 15.dp else 4.dp)
                        .height(2.dp)
                        .clip(CircleShape)
                        .background(if (selected) Color(0xFF4C8DFF) else Color.Transparent)
                )
            }
        }
    }
}

@Composable
private fun FlopramTopBar(
    account: Account,
    tab: MainTab,
    onBack: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelect: (MainTab) -> Unit
) {
    Row(
        Modifier.fillMaxWidth().padding(start = 16.dp, end = 14.dp, top = 7.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        AsyncImage(
            model = R.drawable.flopram_logo,
            contentDescription = "Go to Flopram Home",
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(38.dp).clip(RoundedCornerShape(12.dp))
                .clickable { onSelect(MainTab.HOME) }
        )
        Spacer(Modifier.width(10.dp))
        Text(
            "F L O P R A M",
            color = FlopramPalette.textSecondary,
            fontSize = 10.sp,
            letterSpacing = 2.2.sp,
            modifier = Modifier.clickable { onSelect(MainTab.HOME) }
        )
        Spacer(Modifier.weight(1f))
        IconButton(onClick = { onSelect(MainTab.CHATS) }, modifier = Modifier.size(40.dp)) {
            Icon(Icons.Outlined.Search, contentDescription = "Search Flopram", tint = FlopramPalette.textSecondary, modifier = Modifier.size(22.dp))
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
