package com.flopram.nativeapp

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

// ---------------------------------------------------------------------------
// 4.4.6 Phase 4 — Communities/groups + profiles.
// Every action here calls a real backend route (see the route note on each
// function). Nothing is mocked; loading / empty / error states are explicit.
// This file is additive only: FlopramMainShell.kt, NativeGroupInfo.kt and
// MainActivity.kt are NOT edited by this phase — the exact integration
// snippets live in references/redesign-phase4-communities-log.md.
// ---------------------------------------------------------------------------

/** One group status as returned by GET /api/group-statuses/chat/:chatId (Phase 5). */
internal data class Phase4GroupStatus(
    val id: String,
    val text: String,
    val mediaUrl: String?,
    val mediaType: String?,
    val createdAt: String,
    val expiresAt: String?,
    val authorId: String,
    val authorName: String,
    val authorAvatar: String?,
    val viewed: Boolean,
    val liked: Boolean,
    val likeCount: Int,
    val viewCount: Int
)

/** One granted group-status posting permission (GET /api/group-statuses/permissions/:chatId). */
internal data class Phase4StatusPermission(
    val userId: String,
    val username: String,
    val avatar: String?
)

/** Group settings as returned by GET /api/chats/:id (members carry their server role). */
internal data class Phase4GroupSettings(
    val description: String,
    val onlyAdminsSend: Boolean,
    val onlyAdminsEdit: Boolean,
    val myRole: String
) {
    val isAdmin: Boolean get() = myRole == "admin"
}

internal fun phase4AgeLabel(createdAt: String): String {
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

internal fun phase4ExpiryLabel(expiresAt: String?): String {
    if (expiresAt.isNullOrBlank()) return "No expiry recorded (posted before 4.4.6)"
    return runCatching {
        val expires = java.time.Instant.parse(expiresAt)
        val minutes = java.time.Duration.between(java.time.Instant.now(), expires).toMinutes()
        when {
            minutes <= 0 -> "Expired"
            minutes < 60 -> "Expires in ${minutes}m"
            minutes < 1440 -> "Expires in ${minutes / 60}h"
            else -> "Expires in ${minutes / 1440}d"
        }
    }.getOrDefault("")
}

internal object CommunitiesPhase4Api {
    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(40, TimeUnit.SECONDS)
        .readTimeout(40, TimeUnit.SECONDS)
        .build()

    private fun token(context: Context): String = secureSessionPreferences(context)
        .getString("access_token", null)
        ?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Please sign in again.")

    private fun requestBuilder(context: Context, path: String): Request.Builder = Request.Builder()
        .url(BuildConfig.API_BASE_URL + path)
        .header("Authorization", "Bearer ${token(context)}")
        .header("X-Device-Type", "mobile")

    private suspend fun execute(request: Request): String = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Request failed (${response.code}).")
            }
            raw
        }
    }

    private suspend fun executeJson(request: Request): JSONObject {
        val raw = execute(request)
        return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
    }

    /**
     * GET /api/communities?q= — 4.4.6 server addition
     * (changed-for-github/server/src/routes/communities.ts). Searches joined
     * and discoverable communities by name/description, case-insensitive,
     * across the whole table — the old list endpoint caps discoverable at 50
     * with no search. Without `q` the response is the same { joined,
     * discoverable } shape the list screen already parses.
     */
    suspend fun searchCommunities(context: Context, query: String): JSONObject {
        val path = if (query.isBlank()) "communities"
        else "communities?q=" + Uri.encode(query.trim())
        return executeJson(requestBuilder(context, path).get().build())
    }

    /**
     * POST /api/chats/join/:inviteCode — server/src/routes/chats.ts:530
     * (master). Returns the joined chat JSON (same shape as GET /:id). 404
     * for an unknown/expired code, 200 with the chat when already a member.
     */
    suspend fun joinGroupByInviteCode(context: Context, code: String): JSONObject =
        ChatExtrasApi.postJson(context, "chats/join/" + Uri.encode(code.trim()), JSONObject())

    /**
     * GET /api/chats/:id — server/src/routes/chats.ts:226 (master). The
     * members array carries each member's real server role (`role`), so
     * admin checks in the UI read this, never a locally stored flag.
     */
    suspend fun loadGroupSettings(context: Context, chatId: String, accountId: String): Phase4GroupSettings {
        val json = ChatExtrasApi.getChatJson(context, chatId)
        val members = json.optJSONArray("members") ?: JSONArray()
        var myRole = "member"
        for (index in 0 until members.length()) {
            val item = members.optJSONObject(index) ?: continue
            val id = item.optString("id").ifBlank { item.optString("userId") }
            if (id == accountId) {
                myRole = item.optString("role", "member").ifBlank { "member" }
                break
            }
        }
        return Phase4GroupSettings(
            description = json.optString("description").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
            onlyAdminsSend = json.optBoolean("onlyAdminsSend", false),
            onlyAdminsEdit = json.optBoolean("onlyAdminsEdit", false),
            myRole = myRole
        )
    }

    /**
     * PUT /api/chats/:id/settings { description?, onlyAdminsSend?,
     * onlyAdminsEdit? } — server/src/routes/chats.ts:449 (master).
     * Admin-only on the server (403 "Only admins can edit settings").
     * Only the fields passed are sent; the server ignores the rest.
     */
    suspend fun updateGroupSettings(
        context: Context,
        chatId: String,
        description: String? = null,
        onlyAdminsSend: Boolean? = null,
        onlyAdminsEdit: Boolean? = null
    ): JSONObject {
        val payload = JSONObject()
        if (description != null) payload.put("description", description)
        if (onlyAdminsSend != null) payload.put("onlyAdminsSend", onlyAdminsSend)
        if (onlyAdminsEdit != null) payload.put("onlyAdminsEdit", onlyAdminsEdit)
        return ChatExtrasApi.putJson(context, "chats/" + Uri.encode(chatId) + "/settings", payload)
    }
}

/**
 * Group-status routes. Personal-status routes (POST /statuses/:id/view|like)
 * do NOT work for group statuses — the ids live in a different table. These
 * are the Phase 5 group-status routes
 * (changed-for-github/server/src/routes/groupStatuses.ts).
 */
internal object GroupStatusPhase4Api {
    /** GET /api/group-statuses/chat/:chatId — unexpired only, newest first. */
    suspend fun list(context: Context, chatId: String): List<Phase4GroupStatus> =
        parse(StatusExtrasApi.groupStatuses(context, chatId))

    internal fun parse(array: JSONArray): List<Phase4GroupStatus> = buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val id = item.optString("id")
            if (id.isBlank()) continue
            val user = item.optJSONObject("user") ?: JSONObject()
            val counts = item.optJSONObject("_count") ?: JSONObject()
            add(
                Phase4GroupStatus(
                    id = id,
                    text = item.optString("text").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                    mediaUrl = item.optString("mediaUrl").takeIf { it.isNotBlank() && it != "null" },
                    mediaType = item.optString("mediaType").takeIf { it.isNotBlank() && it != "null" },
                    createdAt = item.optString("createdAt"),
                    expiresAt = item.optString("expiresAt").takeIf { it.isNotBlank() && it != "null" },
                    authorId = item.optString("userId").ifBlank { user.optString("id") },
                    authorName = user.optString("username").ifBlank { "Flopram user" },
                    authorAvatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                    viewed = item.optBoolean("viewed", false),
                    liked = item.optBoolean("liked", false),
                    likeCount = counts.optInt("likes", 0),
                    viewCount = counts.optInt("views", 0)
                )
            )
        }
    }

    /** POST /api/group-statuses/:id/view — member-only, idempotent. */
    suspend fun view(context: Context, statusId: String) {
        ChatExtrasApi.postJson(context, "group-statuses/" + Uri.encode(statusId) + "/view", JSONObject())
    }

    /** POST /api/group-statuses/:id/like — toggle; 400 on your own status. Returns { liked, count }. */
    suspend fun like(context: Context, statusId: String): JSONObject =
        ChatExtrasApi.postJson(context, "group-statuses/" + Uri.encode(statusId) + "/like", JSONObject())

    /** GET /api/group-statuses/:id/views — owner-only on the server (403 otherwise). */
    suspend fun views(context: Context, statusId: String): List<NativeStatusViewer> =
        parsePeople(ChatExtrasApi.getArrayJson(context, "group-statuses/" + Uri.encode(statusId) + "/views"))

    /** GET /api/group-statuses/:id/likes — owner-only on the server (403 otherwise). */
    suspend fun likers(context: Context, statusId: String): List<NativeStatusLiker> =
        parsePeopleLikers(ChatExtrasApi.getArrayJson(context, "group-statuses/" + Uri.encode(statusId) + "/likes"))

    private fun parsePeople(array: JSONArray): List<NativeStatusViewer> = buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val user = item.optJSONObject("user") ?: JSONObject()
            val id = user.optString("id")
            if (id.isBlank()) continue
            add(
                NativeStatusViewer(
                    id = id,
                    username = user.optString("username").ifBlank { "Flopram user" },
                    avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                    createdAt = item.optString("createdAt")
                )
            )
        }
    }

    private fun parsePeopleLikers(array: JSONArray): List<NativeStatusLiker> = buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val user = item.optJSONObject("user") ?: JSONObject()
            val id = user.optString("id")
            if (id.isBlank()) continue
            add(
                NativeStatusLiker(
                    id = id,
                    username = user.optString("username").ifBlank { "Flopram user" },
                    avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                    createdAt = item.optString("createdAt")
                )
            )
        }
    }

    /**
     * POST /api/group-statuses/chat/:chatId { text } — text-only, exactly
     * like the web client (GroupInfoPanel.tsx handlePostStatus). The server
     * allows admins and members with a granted permission (403 otherwise);
     * media posts need a multipart route the server does not have yet, so
     * none is offered here.
     */
    suspend fun createText(context: Context, chatId: String, text: String): Phase4GroupStatus {
        val json = ChatExtrasApi.postJson(
            context,
            "group-statuses/chat/" + Uri.encode(chatId),
            JSONObject().put("text", text)
        )
        return parse(JSONArray().put(json)).firstOrNull()
            ?: throw IllegalStateException("The group update could not be posted.")
    }

    /** GET /api/group-statuses/permissions/:chatId — admin-only on the server. */
    suspend fun permissions(context: Context, chatId: String): List<Phase4StatusPermission> {
        val array = ChatExtrasApi.getArrayJson(context, "group-statuses/permissions/" + Uri.encode(chatId))
        return buildList {
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val user = item.optJSONObject("user") ?: JSONObject()
                val userId = item.optString("userId").ifBlank { user.optString("id") }
                if (userId.isBlank()) continue
                add(
                    Phase4StatusPermission(
                        userId = userId,
                        username = user.optString("username").ifBlank { "Flopram user" },
                        avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                    )
                )
            }
        }
    }

    /** POST /api/group-statuses/permissions/:chatId { userId } — admin-only; 400 if already granted. */
    suspend fun grantPermission(context: Context, chatId: String, userId: String) {
        ChatExtrasApi.postJson(
            context,
            "group-statuses/permissions/" + Uri.encode(chatId),
            JSONObject().put("userId", userId)
        )
    }

    /** DELETE /api/group-statuses/permissions/:chatId/:userId — admin-only. */
    suspend fun revokePermission(context: Context, chatId: String, userId: String) {
        ChatExtrasApi.deleteJson(
            context,
            "group-statuses/permissions/" + Uri.encode(chatId) + "/" + Uri.encode(userId)
        )
    }

    /** DELETE /api/group-statuses/:id — author-only on the server (404 otherwise). */
    suspend fun delete(context: Context, statusId: String) {
        StatusExtrasApi.deleteGroupStatus(context, statusId)
    }
}

/** Own-profile writes. There is no per-user public profile endpoint on the server. */
internal object ProfilePhase4Api {
    /**
     * PUT /api/auth/profile — server/src/routes/auth.ts:206 (master).
     * Accepts username (unique — 400 "Username already taken"), phone,
     * customStatus (sliced to 100 chars server-side) and the visibility
     * fields. Only the keys present in the payload are written; the
     * response is the updated user JSON (subset of fields).
     */
    suspend fun updateProfile(context: Context, payload: JSONObject): JSONObject =
        ChatExtrasApi.putJson(context, "auth/profile", payload)
}

// ---------------------------------------------------------------------------
// Group statuses — viewer entry point from the group itself.
// UpdatesScreen already has a Groups tab + full-screen viewer, but nothing
// links a group chat to it. These two composables are that link: the entry
// row (for GroupInfoSheet / the chat options menu) and the in-group viewer
// sheet, wired to the Phase 5 group-status routes — view marking, likes and
// viewers/likers lists, which the existing viewer deliberately skipped for
// group feeds ("Personal statuses have a view endpoint; group statuses do
// not" — true before Phase 5, no longer true).
// ---------------------------------------------------------------------------

/**
 * Entry row for a group's statuses. Loads the live list once and shows the
 * count + latest author/age; tap opens [GroupStatusViewerSheet]. Loading,
 * error-with-retry and empty states are explicit — the row never pretends
 * there are no updates while the fetch is still running.
 */
@Composable
internal fun GroupStatusEntryRow(
    chatId: String,
    chatTitle: String,
    accountId: String,
    onReplyToStatus: (String, String, String) -> Unit,
    onOpenUpdatesGroups: (() -> Unit)? = null,
    onRefreshChats: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var statuses by remember(chatId) { mutableStateOf<List<Phase4GroupStatus>?>(null) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var showViewer by remember(chatId) { mutableStateOf(false) }

    fun load() {
        scope.launch {
            loading = true
            error = null
            try {
                statuses = GroupStatusPhase4Api.list(context, chatId)
            } catch (e: Exception) {
                error = e.message ?: "Group updates could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(chatId, reload) { load() }

    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .background(FlopramPalette.surface)
            .clickable(enabled = !loading && error == null) { showViewer = true }
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        FlopramIconTile(Icons.Filled.Groups, tint = FlopramPalette.violet, size = 38.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Group updates", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            when {
                loading -> Text("Loading…", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                error != null -> Text(error!!, color = FlopramPalette.danger, fontSize = 12.sp, maxLines = 2)
                statuses.isNullOrEmpty() -> Text("No updates yet — gone in 24 hours once posted.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                else -> {
                    val latest = statuses!!.first()
                    Text(
                        "${statuses!!.size} update${if (statuses!!.size == 1) "" else "s"} · ${latest.authorName} · ${phase4AgeLabel(latest.createdAt)}",
                        color = FlopramPalette.textSecondary,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
        if (error != null) {
            IconButton(onClick = { reload += 1 }, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Filled.Refresh, contentDescription = "Try again", tint = FlopramPalette.accent, modifier = Modifier.size(18.dp))
            }
        } else if (!loading) {
            Icon(Icons.Filled.ChevronRight, contentDescription = "View group updates", tint = FlopramPalette.textSecondary)
        }
    }

    if (showViewer) {
        GroupStatusViewerSheet(
            chatId = chatId,
            chatTitle = chatTitle,
            accountId = accountId,
            onReplyToStatus = onReplyToStatus,
            onOpenUpdatesGroups = onOpenUpdatesGroups,
            onRefreshChats = onRefreshChats,
            onDismiss = { showViewer = false; reload += 1 }
        )
    }
}

/**
 * In-group viewer for a group's statuses, with the Phase 5 parity routes:
 * view-marking on open, like toggle, viewers/likers lists for your own
 * updates, delete for your own updates, reply (via the existing
 * quotedStatus message path), and a text composer gated on the server's
 * real rule — admin, or a granted posting permission.
 */
@Composable
internal fun GroupStatusViewerSheet(
    chatId: String,
    chatTitle: String,
    accountId: String,
    onReplyToStatus: (String, String, String) -> Unit,
    onOpenUpdatesGroups: (() -> Unit)? = null,
    onRefreshChats: () -> Unit = {},
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var statuses by remember(chatId) { mutableStateOf<List<Phase4GroupStatus>>(emptyList()) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var canPost by remember(chatId) { mutableStateOf(false) }
    var canPostKnown by remember(chatId) { mutableStateOf(false) }
    var composerText by remember(chatId) { mutableStateOf("") }
    var posting by remember(chatId) { mutableStateOf(false) }
    var composerError by remember(chatId) { mutableStateOf<String?>(null) }
    var busyLikeId by remember(chatId) { mutableStateOf<String?>(null) }
    var likeError by remember(chatId) { mutableStateOf<String?>(null) }
    var replyTargetId by remember(chatId) { mutableStateOf<String?>(null) }
    var replyText by remember(chatId) { mutableStateOf("") }
    var deleteTarget by remember(chatId) { mutableStateOf<Phase4GroupStatus?>(null) }
    var deleting by remember(chatId) { mutableStateOf(false) }
    var audienceTarget by remember(chatId) { mutableStateOf<Phase4GroupStatus?>(null) }
    var audienceViewers by remember(chatId) { mutableStateOf<List<NativeStatusViewer>>(emptyList()) }
    var audienceLikers by remember(chatId) { mutableStateOf<List<NativeStatusLiker>>(emptyList()) }
    var audienceLoading by remember(chatId) { mutableStateOf(false) }
    var audienceError by remember(chatId) { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            loading = true
            error = null
            try {
                val loaded = GroupStatusPhase4Api.list(context, chatId)
                statuses = loaded
                // View-marking: best-effort, one POST per unviewed status.
                // The server records the view; a failure here only means
                // this device's view is not counted, never a broken viewer.
                loaded.filter { !it.viewed }.forEach { item ->
                    runCatching { GroupStatusPhase4Api.view(context, item.id) }
                }
                if (loaded.any { !it.viewed }) {
                    statuses = loaded.map { it.copy(viewed = true) }
                }
            } catch (e: Exception) {
                error = e.message ?: "Group updates could not be loaded."
            } finally {
                loading = false
            }
        }
        scope.launch {
            // Posting rule, from the server only: admin role on this chat,
            // or a granted permission row. Both are fetched, never assumed.
            val details = runCatching { GroupInfoApi.load(context, chatId) }.getOrNull()
            val isAdmin = details?.members?.any { it.id == accountId && it.role == "admin" } == true
            val permitted = if (isAdmin) true else runCatching {
                GroupStatusPhase4Api.permissions(context, chatId).any { it.userId == accountId }
            }.getOrDefault(false)
            canPost = isAdmin || permitted
            canPostKnown = true
        }
    }

    LaunchedEffect(chatId, reload) { load() }

    FlopramSheet(
        title = "Group updates",
        subtitle = chatTitle + " · gone in 24 hours",
        onDismissRequest = onDismiss
    ) {
        if (onOpenUpdatesGroups != null) {
            TextButton(onClick = onOpenUpdatesGroups, modifier = Modifier.fillMaxWidth()) {
                Text("Open full-screen viewer in Updates →", color = FlopramPalette.accent, fontSize = 12.sp)
            }
        }
        if (loading && statuses.isEmpty()) {
            Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
            }
        }
        error?.let { message ->
            Text(message, color = FlopramPalette.danger, fontSize = 12.sp)
            TextButton(onClick = { reload += 1 }) { Text("Try again") }
        }
        if (!loading && error == null && statuses.isEmpty()) {
            FlopramEmptyState(
                icon = Icons.Filled.Groups,
                title = "No group updates yet",
                body = "Status posted inside this group will appear here and disappear after 24 hours."
            )
        }
        // Composer — shown only when the server says this user may post.
        if (canPostKnown) {
            if (canPost) {
                OutlinedTextField(
                    value = composerText,
                    onValueChange = { if (it.length <= 500) composerText = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Post a group update…") },
                    singleLine = false,
                    minLines = 1,
                    maxLines = 4,
                    shape = RoundedCornerShape(14.dp)
                )
                composerError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    FlopramPrimaryButton(
                        text = if (posting) "Posting…" else "Post update",
                        enabled = !posting && composerText.trim().isNotBlank(),
                        loading = posting,
                        onClick = {
                            val text = composerText.trim()
                            if (text.isBlank() || posting) return@FlopramPrimaryButton
                            posting = true
                            composerError = null
                            scope.launch {
                                try {
                                    val created = GroupStatusPhase4Api.createText(context, chatId, text)
                                    statuses = listOf(created) + statuses
                                    composerText = ""
                                    onRefreshChats()
                                } catch (e: Exception) {
                                    composerError = e.message ?: "The update could not be posted."
                                } finally {
                                    posting = false
                                }
                            }
                        }
                    )
                }
            } else {
                Text(
                    "Only admins and approved members can post group updates.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp
                )
            }
        }
        likeError?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
        Column(
            Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            statuses.forEach { status ->
                val isOwn = status.authorId == accountId
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(FlopramPalette.surface)
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        FlopramAvatar(status.authorAvatar, status.authorName, 36.dp)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(status.authorName + if (isOwn) " (you)" else "", color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(phase4AgeLabel(status.createdAt) + " · " + phase4ExpiryLabel(status.expiresAt), color = FlopramPalette.textSecondary, fontSize = 11.sp, maxLines = 1)
                        }
                        if (isOwn) {
                            IconButton(onClick = { deleteTarget = status }, enabled = !deleting, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Filled.Delete, contentDescription = "Delete update", tint = FlopramPalette.danger, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                    if (status.mediaUrl != null) {
                        AsyncImage(
                            model = absoluteMediaUrl(status.mediaUrl),
                            contentDescription = "Status media",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(12.dp))
                        )
                    }
                    if (status.text.isNotBlank()) {
                        Text(status.text, color = FlopramPalette.textPrimary, fontSize = 14.sp, lineHeight = 20.sp)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (!isOwn) {
                            TextButton(
                                enabled = busyLikeId != status.id,
                                onClick = {
                                    busyLikeId = status.id
                                    likeError = null
                                    scope.launch {
                                        try {
                                            val result = GroupStatusPhase4Api.like(context, status.id)
                                            val liked = result.optBoolean("liked")
                                            val count = result.optInt("count")
                                            statuses = statuses.map {
                                                if (it.id == status.id) it.copy(liked = liked, likeCount = count) else it
                                            }
                                        } catch (e: Exception) {
                                            likeError = e.message ?: "The like could not be updated."
                                        } finally {
                                            busyLikeId = null
                                        }
                                    }
                                }
                            ) {
                                Icon(
                                    if (status.liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                                    contentDescription = if (status.liked) "Unlike" else "Like",
                                    tint = if (status.liked) FlopramPalette.danger else FlopramPalette.textSecondary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(Modifier.width(4.dp))
                                Text("${status.likeCount}", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                        } else {
                            TextButton(onClick = {
                                audienceTarget = status
                                audienceViewers = emptyList()
                                audienceLikers = emptyList()
                                audienceLoading = true
                                audienceError = null
                                scope.launch {
                                    try {
                                        audienceViewers = GroupStatusPhase4Api.views(context, status.id)
                                        audienceLikers = GroupStatusPhase4Api.likers(context, status.id)
                                    } catch (e: Exception) {
                                        audienceError = e.message ?: "Viewers could not be loaded."
                                    } finally {
                                        audienceLoading = false
                                    }
                                }
                            }) {
                                Icon(Icons.Filled.Visibility, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("${status.viewCount} views · ${status.likeCount} likes", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = {
                            replyTargetId = if (replyTargetId == status.id) null else status.id
                            replyText = ""
                        }) {
                            Text("Reply", color = FlopramPalette.accent, fontSize = 12.sp)
                        }
                    }
                    if (replyTargetId == status.id) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = replyText,
                                onValueChange = { if (it.length <= 500) replyText = it },
                                modifier = Modifier.weight(1f),
                                singleLine = true,
                                placeholder = { Text("Reply to ${status.authorName}…", color = FlopramPalette.textTertiary) },
                                shape = RoundedCornerShape(14.dp)
                            )
                            IconButton(
                                enabled = replyText.trim().isNotBlank(),
                                onClick = {
                                    val text = replyText.trim()
                                    if (text.isBlank()) return@IconButton
                                    onReplyToStatus(status.authorId, status.id, text)
                                    replyTargetId = null
                                    replyText = ""
                                    onDismiss()
                                }
                            ) {
                                Icon(Icons.Filled.Send, contentDescription = "Send reply", tint = FlopramPalette.accent)
                            }
                        }
                    }
                }
            }
        }
    }

    deleteTarget?.let { target ->
        FlopramDialog(
            title = "Delete this update?",
            message = "It will be removed for everyone in the group.",
            onDismissRequest = { if (!deleting) deleteTarget = null },
            confirmLabel = if (deleting) "Deleting…" else "Delete",
            destructive = true,
            confirmEnabled = !deleting,
            onConfirm = {
                deleting = true
                scope.launch {
                    try {
                        GroupStatusPhase4Api.delete(context, target.id)
                        statuses = statuses.filterNot { it.id == target.id }
                        deleteTarget = null
                    } catch (e: Exception) {
                        likeError = e.message ?: "The update could not be deleted."
                        deleteTarget = null
                    } finally {
                        deleting = false
                    }
                }
            }
        )
    }

    audienceTarget?.let { target ->
        FlopramSheet(
            title = "Who saw this update",
            subtitle = "${target.viewCount} views · ${target.likeCount} likes",
            onDismissRequest = { audienceTarget = null }
        ) {
            if (audienceLoading) {
                LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
            }
            audienceError?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
            if (!audienceLoading && audienceError == null) {
                if (audienceViewers.isEmpty() && audienceLikers.isEmpty()) {
                    Text("No views yet.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                } else {
                    Column(Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        audienceViewers.forEach { viewer ->
                            val liked = audienceLikers.any { it.id == viewer.id }
                            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                FlopramAvatar(viewer.avatar, viewer.username, 32.dp)
                                Spacer(Modifier.width(10.dp))
                                Text(viewer.username, color = FlopramPalette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (liked) Icon(Icons.Filled.Favorite, contentDescription = "Liked", tint = FlopramPalette.danger, modifier = Modifier.size(14.dp))
                                Text(phase4AgeLabel(viewer.createdAt), color = FlopramPalette.textSecondary, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Group admin controls — the web parity pieces GroupInfoPanel.tsx already
// has and native did not: status posting rights, group permission toggles.
// Roles always come from the server (GroupInfoApi.load / GET /api/chats/:id
// member roles); the sheets never trust a locally stored flag.
// ---------------------------------------------------------------------------

/**
 * Status posting rights (admin-only). Lists the members the server has
 * granted posting permission to and lets an admin grant/revoke it, exactly
 * like the web GroupInfoPanel "Status Posting Rights" section.
 * `members` is the server member list from GroupInfoApi.load.
 */
@Composable
internal fun GroupStatusPermissionsSheet(
    chatId: String,
    members: List<NativeGroupMember>,
    accountId: String,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var granted by remember(chatId) { mutableStateOf<List<Phase4StatusPermission>>(emptyList()) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var search by remember(chatId) { mutableStateOf("") }
    var busyUserId by remember(chatId) { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            loading = true
            error = null
            try {
                granted = GroupStatusPhase4Api.permissions(context, chatId)
            } catch (e: Exception) {
                error = e.message ?: "Posting rights could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(chatId, reload) { load() }

    val grantedIds = granted.map { it.userId }.toSet()
    val candidates = members.filter { member ->
        member.id != accountId && member.role != "admin" && member.id !in grantedIds &&
            (search.isBlank() || member.username.contains(search, true))
    }

    FlopramSheet(
        title = "Status posting rights",
        subtitle = "Admins can always post. Grant other members the right to post group updates.",
        onDismissRequest = onDismiss
    ) {
        if (loading && granted.isEmpty()) {
            LinearProgressIndicator(Modifier.fillMaxWidth(), color = FlopramPalette.accent)
        }
        error?.let { message ->
            Text(message, color = FlopramPalette.danger, fontSize = 12.sp)
            TextButton(onClick = { reload += 1 }) { Text("Try again") }
        }
        if (!loading && error == null && granted.isEmpty()) {
            Text("No member has been granted posting rights yet.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
        }
        granted.forEach { permission ->
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                FlopramAvatar(permission.avatar, permission.username, 34.dp)
                Spacer(Modifier.width(10.dp))
                Text(permission.username, color = FlopramPalette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                TextButton(
                    enabled = busyUserId != permission.userId,
                    onClick = {
                        busyUserId = permission.userId
                        scope.launch {
                            try {
                                GroupStatusPhase4Api.revokePermission(context, chatId, permission.userId)
                                granted = granted.filterNot { it.userId == permission.userId }
                            } catch (e: Exception) {
                                error = e.message ?: "The right could not be revoked."
                            } finally {
                                busyUserId = null
                            }
                        }
                    }
                ) { Text("Revoke", color = FlopramPalette.danger, fontSize = 12.sp) }
            }
        }
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(
            value = search,
            onValueChange = { search = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = { Text("Search members…", color = FlopramPalette.textSecondary) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
            shape = RoundedCornerShape(14.dp)
        )
        Column(Modifier.heightIn(max = 220.dp).verticalScroll(rememberScrollState())) {
            candidates.take(20).forEach { member ->
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    FlopramAvatar(member.avatar, member.username, 34.dp)
                    Spacer(Modifier.width(10.dp))
                    Text(member.username, color = FlopramPalette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    TextButton(
                        enabled = busyUserId != member.id,
                        onClick = {
                            busyUserId = member.id
                            scope.launch {
                                try {
                                    GroupStatusPhase4Api.grantPermission(context, chatId, member.id)
                                    granted = granted + Phase4StatusPermission(member.id, member.username, member.avatar)
                                } catch (e: Exception) {
                                    error = e.message ?: "The right could not be granted."
                                } finally {
                                    busyUserId = null
                                }
                            }
                        }
                    ) { Text("Grant", color = FlopramPalette.accent, fontSize = 12.sp) }
                }
            }
            if (candidates.isEmpty() && !loading) {
                Text("No other members available to grant.", color = FlopramPalette.textSecondary, fontSize = 11.sp, modifier = Modifier.padding(vertical = 8.dp))
            }
        }
    }
}

/**
 * Group permission toggles + description (admin-only on the server).
 * Non-admins see the live values read-only with an honest note — the
 * toggles are not shown as working controls to someone who cannot use them.
 * Mirrors the web GroupInfoPanel "Group Permissions" section.
 */
@Composable
internal fun GroupSettingsSheet(
    chatId: String,
    accountId: String,
    onDismiss: () -> Unit,
    onChanged: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var settings by remember(chatId) { mutableStateOf<Phase4GroupSettings?>(null) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var description by remember(chatId) { mutableStateOf("") }
    var onlyAdminsSend by remember(chatId) { mutableStateOf(false) }
    var onlyAdminsEdit by remember(chatId) { mutableStateOf(false) }
    var saving by remember(chatId) { mutableStateOf(false) }
    var status by remember(chatId) { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            loading = true
            error = null
            try {
                val loaded = CommunitiesPhase4Api.loadGroupSettings(context, chatId, accountId)
                settings = loaded
                description = loaded.description
                onlyAdminsSend = loaded.onlyAdminsSend
                onlyAdminsEdit = loaded.onlyAdminsEdit
            } catch (e: Exception) {
                error = e.message ?: "Group settings could not be loaded."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(chatId, reload) { load() }

    fun save(nextDescription: String?, nextSend: Boolean?, nextEdit: Boolean?) {
        if (saving) return
        saving = true
        status = null
        scope.launch {
            try {
                CommunitiesPhase4Api.updateGroupSettings(context, chatId, nextDescription, nextSend, nextEdit)
                status = "Group settings saved."
                onChanged()
            } catch (e: Exception) {
                status = e.message ?: "Group settings could not be saved."
                // Re-read the server value so a failed toggle never shows a lie.
                reload += 1
            } finally {
                saving = false
            }
        }
    }

    FlopramSheet(
        title = "Group settings",
        subtitle = "Who can send messages and edit this group",
        onDismissRequest = { if (!saving) onDismiss() }
    ) {
        if (loading && settings == null) {
            Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
            }
        }
        error?.let { message ->
            Text(message, color = FlopramPalette.danger, fontSize = 12.sp)
            TextButton(onClick = { reload += 1 }) { Text("Try again") }
        }
        val current = settings
        if (current != null) {
            if (!current.isAdmin) {
                Text(
                    "Only admins can change group settings. You are a member.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp
                )
                Spacer(Modifier.height(8.dp))
                Text("Description: " + current.description.ifBlank { "—" }, color = FlopramPalette.textPrimary, fontSize = 13.sp)
                Text("Only admins can send: " + if (current.onlyAdminsSend) "On" else "Off", color = FlopramPalette.textPrimary, fontSize = 13.sp)
                Text("Only admins can edit: " + if (current.onlyAdminsEdit) "On" else "Off", color = FlopramPalette.textPrimary, fontSize = 13.sp)
            } else {
                OutlinedTextField(
                    value = description,
                    onValueChange = { if (it.length <= 240) description = it },
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Group description") },
                    minLines = 2,
                    maxLines = 4,
                    shape = RoundedCornerShape(14.dp)
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Only admins can send messages", color = FlopramPalette.textPrimary, fontSize = 14.sp)
                        Text("Members can read but not post.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                    }
                    Switch(
                        checked = onlyAdminsSend,
                        onCheckedChange = {
                            onlyAdminsSend = it
                            save(null, it, null)
                        },
                        enabled = !saving
                    )
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Only admins can edit group info", color = FlopramPalette.textPrimary, fontSize = 14.sp)
                        Text("Name, description and photo.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                    }
                    Switch(
                        checked = onlyAdminsEdit,
                        onCheckedChange = {
                            onlyAdminsEdit = it
                            save(null, null, it)
                        },
                        enabled = !saving
                    )
                }
                status?.let {
                    Text(it, color = if (it.contains("saved")) FlopramPalette.success else FlopramPalette.danger, fontSize = 11.sp)
                }
                FlopramPrimaryButton(
                    text = if (saving) "Saving…" else "Save description",
                    enabled = !saving && description != current.description,
                    loading = saving,
                    onClick = { save(description.trim(), null, null) },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

/**
 * Group notification controls. The per-group mute is a real server setting
 * (PUT /api/messages/mute/:chatId, Phase 3); the Groups toggle is the local
 * notification preference that already gates group notifications in
 * FlopramNotifications.kt. The sheet says plainly that notifications are
 * delivered while the app is alive and that killed-app delivery uses FCM
 * (ported in Phase 2/5 — token sync runs at startup).
 */
@Composable
internal fun GroupNotificationsSheet(
    chatId: String,
    chatTitle: String,
    isMuted: Boolean,
    onMutedChanged: (Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var muted by remember(chatId) { mutableStateOf(isMuted) }
    var groupsEnabled by remember { mutableStateOf(NotificationPreferences.groupsEnabled(context)) }
    var busy by remember(chatId) { mutableStateOf(false) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }

    FlopramSheet(
        title = "Group notifications",
        subtitle = chatTitle,
        onDismissRequest = { if (!busy) onDismiss() }
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            FlopramIconTile(if (muted) Icons.Filled.NotificationsOff else Icons.Filled.Notifications, tint = FlopramPalette.warning, size = 38.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Mute this group", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    if (muted) "Muted · you will not be notified" else "Get notified about new messages",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp
                )
            }
            Switch(
                checked = !muted,
                onCheckedChange = { wantOn ->
                    if (busy) return@Switch
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            ChatPhase3Api.setMuted(context, chatId, !wantOn)
                            muted = !wantOn
                            onMutedChanged(muted)
                        } catch (e: Exception) {
                            error = e.message ?: "The mute setting could not be changed."
                        } finally {
                            busy = false
                        }
                    }
                },
                enabled = !busy
            )
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            FlopramIconTile(Icons.Filled.Groups, tint = FlopramPalette.accent, size = 38.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Group notifications", color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text("Applies to every group, not just this one.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
            }
            Switch(
                checked = groupsEnabled,
                onCheckedChange = {
                    groupsEnabled = it
                    NotificationPreferences.setGroupsEnabled(context, it)
                }
            )
        }
        error?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
        Text(
            "Notifications arrive while Flopram is running. If the app is force-stopped, delivery needs push — the FCM service is in this build and registers its token at startup.",
            color = FlopramPalette.textSecondary,
            fontSize = 11.sp,
            lineHeight = 16.sp
        )
    }
}

/**
 * Join a group with an invite code. The code is created in GroupInfoSheet
 * (POST /api/chats/:id/invite-code, admin-only); until now there was no
 * native UI to redeem one. Success hands the joined chat JSON to [onJoined]
 * so the caller can open the conversation.
 */
@Composable
internal fun JoinGroupByCodeSheet(
    onJoined: (JSONObject) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var joined by remember { mutableStateOf<JSONObject?>(null) }

    FlopramSheet(
        title = "Join a group",
        subtitle = "Paste the invite code shared by a group admin.",
        onDismissRequest = { if (!busy) onDismiss() }
    ) {
        val done = joined
        if (done != null) {
            Text(
                "You joined “" + done.optString("name").ifBlank { "Group" } + "”.",
                color = FlopramPalette.success,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold
            )
            Spacer(Modifier.height(10.dp))
            FlopramPrimaryButton(
                text = "Open group",
                onClick = { onJoined(done) },
                modifier = Modifier.fillMaxWidth()
            )
        } else {
            OutlinedTextField(
                value = code,
                onValueChange = { code = it.trim().take(32) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Invite code") },
                placeholder = { Text("e.g. k3x9qm2a1b", color = FlopramPalette.textTertiary) },
                shape = FlopramFieldShape
            )
            error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
            FlopramPrimaryButton(
                text = if (busy) "Joining…" else "Join group",
                enabled = !busy && code.trim().isNotBlank(),
                loading = busy,
                onClick = {
                    val trimmed = code.trim()
                    if (trimmed.isBlank() || busy) return@FlopramPrimaryButton
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            joined = CommunitiesPhase4Api.joinGroupByInviteCode(context, trimmed)
                        } catch (e: Exception) {
                            error = e.message ?: "Could not join this group."
                        } finally {
                            busy = false
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

// ---------------------------------------------------------------------------
// Profiles.
// Data source for other users: GET /api/chats/users (MainActivity.getUsers),
// which the server already filters by the viewed user's privacy settings —
// lastSeen is null unless lastSeenVisibility == "everyone", customStatus is
// null unless aboutVisibility == "everyone" (chats.ts:206). This sheet shows
// exactly what the server returned and says so when a field was withheld;
// it never renders another user's email or phone, even though the /users
// payload contains email — that field is not shown by design.
// Own profile: GET /api/auth/me (Account) + PUT /api/auth/profile for edits.
// There is no public per-user profile endpoint on the server, so profiles
// resolve from the already-loaded contacts list (see the integration
// snippets); a contact the app has never listed cannot be opened yet.
// ---------------------------------------------------------------------------

/** Full-screen profile photo with pinch zoom, mirroring FullScreenImageViewer. */
@Composable
internal fun ProfilePhotoViewer(
    avatarUrl: String,
    name: String,
    onDismiss: () -> Unit
) {
    var scale by remember(avatarUrl) { mutableStateOf(1f) }
    var offset by remember(avatarUrl) { mutableStateOf(Offset.Zero) }
    val transformState = rememberTransformableState { zoomChange, panChange, _ ->
        scale = (scale * zoomChange).coerceIn(1f, 5f)
        offset = if (scale > 1f) offset + panChange else Offset.Zero
    }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            AsyncImage(
                model = absoluteMediaUrl(avatarUrl),
                contentDescription = "$name profile picture",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize()
                    .graphicsLayer(
                        scaleX = scale,
                        scaleY = scale,
                        translationX = offset.x,
                        translationY = offset.y
                    )
                    .transformable(transformState)
            )
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    name,
                    color = Color.White,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                IconButton(onClick = onDismiss, modifier = Modifier.size(40.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.45f))) {
                    Icon(Icons.Filled.Close, contentDescription = "Close photo", tint = Color.White)
                }
            }
        }
    }
}

/**
 * Full profile sheet for another user, or for yourself.
 *
 * Privacy, enforced by what the server returns (see the file header):
 * - lastSeen: shown only when non-null; null means the user hid it.
 * - about/customStatus: shown only when non-null; null means hidden.
 * - email/phone: shown for yourself only, from [account]. Never for others.
 * - avatar: the server does not enforce profilePicVisibility in the /users
 *   route today, so the photo is shown as returned; see the log.
 */
@Composable
internal fun UserProfileSheet(
    contact: NativeContact,
    accountId: String,
    account: Account,
    commonGroups: List<NativeChat> = emptyList(),
    onMessage: (NativeContact) -> Unit,
    onViewChannel: ((String) -> Unit)? = null,
    onOpenChat: ((NativeChat) -> Unit)? = null,
    onEditOwnProfile: (() -> Unit)? = null,
    onOpenPrivacySettings: (() -> Unit)? = null,
    onDismiss: () -> Unit
) {
    val isSelf = contact.id == accountId
    var showPhoto by remember(contact.id) { mutableStateOf(false) }

    val presenceLine = when {
        contact.online -> "Online"
        else -> nativeLastSeenLabel(contact.lastSeen) ?: "Last seen not shared"
    }

    FlopramSheet(
        title = contact.username,
        subtitle = if (isSelf) "Your profile" else "@${contact.username}",
        onDismissRequest = onDismiss
    ) {
        Column(
            Modifier.heightIn(max = 520.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(88.dp).clip(CircleShape)
                        .clickable(enabled = !contact.avatar.isNullOrBlank()) { showPhoto = true },
                    contentAlignment = Alignment.Center
                ) {
                    FlopramAvatar(contact.avatar, contact.username, 88.dp, online = contact.online)
                }
                Spacer(Modifier.width(16.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(contact.username, color = FlopramPalette.textPrimary, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        presenceLine,
                        color = if (contact.online) FlopramPalette.success else FlopramPalette.textSecondary,
                        fontSize = 13.sp
                    )
                    if (!contact.avatar.isNullOrBlank()) {
                        Text("Tap the photo to view it full size.", color = FlopramPalette.textTertiary, fontSize = 11.sp)
                    }
                }
            }

            FlopramSectionLabel("About")
            Text(
                contact.customStatus ?: "About not shared.",
                color = if (contact.customStatus.isNullOrBlank()) FlopramPalette.textSecondary else FlopramPalette.textPrimary,
                fontSize = 14.sp,
                lineHeight = 20.sp
            )

            if (isSelf) {
                FlopramSectionLabel("Contact details")
                Text(account.email, color = FlopramPalette.textPrimary, fontSize = 14.sp)
                Text(
                    account.phone ?: "No phone number added",
                    color = FlopramPalette.textSecondary,
                    fontSize = 13.sp
                )
                if (onOpenPrivacySettings != null) {
                    FlopramActionRow(
                        "Privacy — who sees your last seen, photo and about",
                        Icons.Filled.Shield,
                        onClick = onOpenPrivacySettings,
                        supporting = "Last seen: ${account.lastSeenVisibility} · Photo: ${account.profilePicVisibility} · About: ${account.aboutVisibility}"
                    )
                }
            } else {
                Text(
                    "Phone and email are never shown for other people.",
                    color = FlopramPalette.textTertiary,
                    fontSize = 11.sp
                )
            }

            if (commonGroups.isNotEmpty()) {
                FlopramSectionLabel("Common groups")
                commonGroups.forEach { group ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(FlopramPalette.surface)
                            .then(if (onOpenChat != null) Modifier.clickable { onOpenChat(group) } else Modifier)
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Filled.Groups, contentDescription = null, tint = FlopramPalette.accent)
                        Spacer(Modifier.width(8.dp))
                        Text(group.title, color = FlopramPalette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (onOpenChat != null) Icon(Icons.Filled.ChevronRight, contentDescription = "Open group", tint = FlopramPalette.textSecondary, modifier = Modifier.size(16.dp))
                    }
                }
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (isSelf) {
                    if (onEditOwnProfile != null) {
                        // The editor lives with the caller (ProfileScreen /
                        // Account section), which owns the real avatar upload
                        // (PUT /api/auth/avatar). This sheet never fakes it.
                        FlopramPrimaryButton(text = "Edit profile", icon = Icons.Filled.Edit, onClick = onEditOwnProfile, modifier = Modifier.weight(1f))
                    }
                } else {
                    FlopramPrimaryButton(
                        text = "Message",
                        icon = Icons.Filled.Send,
                        onClick = { onMessage(contact) },
                        modifier = Modifier.weight(1f)
                    )
                    if (onViewChannel != null) {
                        FlopramSecondaryButton(
                            text = "Channel",
                            onClick = { onViewChannel(contact.id) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
            if (!isSelf) {
                Text(
                    "Block and report live in the chat options menu for this person.",
                    color = FlopramPalette.textTertiary,
                    fontSize = 11.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }

    if (showPhoto && !contact.avatar.isNullOrBlank()) {
        ProfilePhotoViewer(avatarUrl = contact.avatar!!, name = contact.username, onDismiss = { showPhoto = false })
    }
}

/**
 * Own-profile editor: display name + about + photo.
 *
 * - Display name: PUT /api/auth/profile { username } — the server enforces
 *   uniqueness and answers 400 "Username already taken"; that message is
 *   shown as-is, never swallowed.
 * - About: PUT /api/auth/profile { customStatus } — server slices to 100.
 * - Photo: [onUploadAvatar] is the existing avatar upload
 *   (PUT /api/auth/avatar multipart, MainActivity) passed in by the caller;
 *   this sheet only picks the image and reports success/failure.
 * - [onSaved] fires after a successful save, carrying the new username and
 *   status, so the caller can refresh the account (GET /api/auth/me) — e.g.
 *   via the existing `onSettingsAction("profile", …)` path, which refreshes
 *   the account in MainActivity.
 */
@Composable
internal fun ProfileEditorSheet(
    account: Account,
    onUploadAvatar: suspend (Uri) -> Unit,
    onSaved: (String, String?) -> Unit,
    onOpenPrivacySettings: (() -> Unit)? = null,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var username by remember(account.id) { mutableStateOf(account.username) }
    var status by remember(account.id) { mutableStateOf(account.customStatus.orEmpty()) }
    var busy by remember(account.id) { mutableStateOf(false) }
    var avatarBusy by remember(account.id) { mutableStateOf(false) }
    var message by remember(account.id) { mutableStateOf<String?>(null) }
    var avatarEditorUri by remember(account.id) { mutableStateOf<Uri?>(null) }
    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) avatarEditorUri = picked
    }

    val usernameChanged = username.trim() != account.username
    val statusChanged = status.trim() != (account.customStatus.orEmpty())
    val canSave = !busy && !avatarBusy &&
        (usernameChanged || statusChanged) &&
        username.trim().isNotBlank()

    FlopramSheet(
        title = "Edit profile",
        subtitle = "Display name, about and photo",
        onDismissRequest = { if (!busy && !avatarBusy) onDismiss() }
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            FlopramAvatar(account.avatar, account.username, 64.dp)
            Spacer(Modifier.width(14.dp))
            FlopramSecondaryButton(
                text = if (avatarBusy) "Uploading…" else "Change photo",
                icon = Icons.Filled.Edit,
                enabled = !avatarBusy && !busy,
                onClick = { avatarPicker.launch("image/*") }
            )
        }
        OutlinedTextField(
            value = username,
            onValueChange = { username = it.take(30) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            label = { Text("Display name") },
            supportingText = { Text("Usernames are unique — a taken name is refused by the server.") },
            shape = FlopramFieldShape
        )
        OutlinedTextField(
            value = status,
            onValueChange = { if (it.length <= 100) status = it },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("About") },
            supportingText = { Text("${status.length}/100") },
            singleLine = false,
            minLines = 1,
            maxLines = 3,
            shape = FlopramFieldShape
        )
        message?.let {
            Text(
                it,
                color = if (it.contains("saved") || it.contains("updated")) FlopramPalette.success else FlopramPalette.danger,
                fontSize = 12.sp
            )
        }
        if (onOpenPrivacySettings != null) {
            FlopramActionRow(
                "Privacy — who sees your last seen, photo and about",
                Icons.Filled.Shield,
                onClick = onOpenPrivacySettings,
                supporting = "Last seen: ${account.lastSeenVisibility} · Photo: ${account.profilePicVisibility} · About: ${account.aboutVisibility}"
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            FlopramSecondaryButton(text = "Cancel", onClick = onDismiss, enabled = !busy && !avatarBusy, modifier = Modifier.weight(1f))
            FlopramPrimaryButton(
                text = if (busy) "Saving…" else "Save",
                enabled = canSave,
                loading = busy,
                onClick = {
                    val payload = JSONObject()
                    if (usernameChanged) payload.put("username", username.trim())
                    if (statusChanged) payload.put("customStatus", status.trim().ifBlank { JSONObject.NULL })
                    if (payload.length() == 0) return@FlopramPrimaryButton
                    busy = true
                    message = null
                    scope.launch {
                        try {
                            ProfilePhase4Api.updateProfile(context, payload)
                            message = "Profile saved."
                            onSaved(username.trim(), status.trim().ifBlank { null })
                        } catch (e: Exception) {
                            message = e.message ?: "Profile could not be saved."
                        } finally {
                            busy = false
                        }
                    }
                },
                modifier = Modifier.weight(1f)
            )
        }
    }

    avatarEditorUri?.let { uri ->
        ImageEditorDialog(
            sourceUri = uri,
            onCancel = { avatarEditorUri = null },
            onDone = { edited ->
                avatarEditorUri = null
                avatarBusy = true
                message = null
                scope.launch {
                    try {
                        onUploadAvatar(edited)
                        message = "Photo updated."
                        onSaved(account.username, account.customStatus)
                    } catch (e: Exception) {
                        message = e.message ?: "Photo could not be uploaded."
                    } finally {
                        avatarBusy = false
                    }
                }
            }
        )
    }
}
