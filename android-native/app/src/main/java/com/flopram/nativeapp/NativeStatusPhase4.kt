package com.flopram.nativeapp

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.PersonOff
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VolumeOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

// ---------------------------------------------------------------------------
// Flopram 4.4.6 — Phase 4 (social / statuses), statuses piece.
// New file only: FlopramMainShell.kt, MainActivity.kt and every other
// existing file are untouched. Integration happens through the exact
// snippets in references/redesign-phase4-status-log.md §8.
//
// What already worked and is NOT rebuilt here:
//  * 1-1 status list / composer (single file) / viewer with tap zones,
//    6 s auto-advance, static progress segments, viewed/unviewed rings
//    and dots, like button, viewers + likers lists (own statuses),
//    delete, and replies via quotedStatus messages.
//  * Group-status list / viewer / delete (NativeStatusExtras +
//    parseGroupStatusFeeds); the Phase 5 backend already added
//    expiresAt / likes / views to groupStatuses.ts.
// What this file adds:
//  * Group-status view / like / viewers / likers wired to the real
//    Phase 5 endpoints (the old viewer never called them and
//    parseGroupStatusFeeds hard-coded viewed=false, liked=false,
//    likeCount=0, viewCount=0).
//  * 24 h expiry display, animated per-segment progress, swipe
//    between contacts in the viewer, heart-burst on a server-confirmed
//    like, per-contact status mute, per-status audience, and
//    multi-file publish.
// No mock data, no fake buttons: every action below calls a real
// endpoint and surfaces loading / error / empty states.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 1. API — group statuses, mute, audience. Same authenticated client as
//    StatusExtrasApi (ChatExtrasApi, token + device headers).
// ---------------------------------------------------------------------------

internal object StatusPhase4Api {
    suspend fun markGroupStatusViewed(context: Context, statusId: String) {
        ChatExtrasApi.postJson(context, "group-statuses/" + Uri.encode(statusId) + "/view", JSONObject())
    }

    /** Returns the server's {liked, count} — callers must render that, never a local guess. */
    suspend fun toggleGroupStatusLike(context: Context, statusId: String): JSONObject =
        ChatExtrasApi.postJson(context, "group-statuses/" + Uri.encode(statusId) + "/like", JSONObject())

    suspend fun groupViewers(context: Context, statusId: String): List<NativeStatusViewer> {
        val array = ChatExtrasApi.getArrayJson(context, "group-statuses/" + Uri.encode(statusId) + "/views")
        return parsePeople(array)
    }

    suspend fun groupLikers(context: Context, statusId: String): List<NativeStatusLiker> {
        val array = ChatExtrasApi.getArrayJson(context, "group-statuses/" + Uri.encode(statusId) + "/likes")
        return buildList {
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
    }

    suspend fun muteStatusUser(context: Context, userId: String): JSONObject =
        ChatExtrasApi.postJson(context, "statuses/mute/" + Uri.encode(userId), JSONObject())

    suspend fun unmuteStatusUser(context: Context, userId: String): JSONObject =
        ChatExtrasApi.deleteJson(context, "statuses/mute/" + Uri.encode(userId))

    /** Users the caller has muted, newest first. Empty list = nobody muted. */
    suspend fun mutedStatusUsers(context: Context): List<NativeStatusViewer> {
        val array = ChatExtrasApi.getArrayJson(context, "statuses/muted")
        return buildList {
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val id = item.optString("id")
                if (id.isBlank()) continue
                add(
                    NativeStatusViewer(
                        id = id,
                        username = item.optString("username").ifBlank { "Flopram user" },
                        avatar = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                        createdAt = item.optString("mutedAt")
                    )
                )
            }
        }
    }

    suspend fun updateStatusAudience(context: Context, statusId: String, audience: StatusAudience): JSONObject =
        ChatExtrasApi.putJson(
            context,
            "statuses/" + Uri.encode(statusId) + "/audience",
            audience.toRequestJson()
        )

    /** Same row shape as the 1-1 GET /:id/views list (StatusExtrasApi.parseViewers). */
    private fun parsePeople(array: JSONArray): List<NativeStatusViewer> = buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val user = item.optJSONObject("user") ?: JSONObject()
            val id = item.optString("id")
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
}

// ---------------------------------------------------------------------------
// 2. Per-status audience. Server-enforced in GET /api/statuses
//    (statuses.ts, Phase 4): "everyone" is visible to all; "only" is
//    visible to the author + the listed users; "except" is visible to
//    everyone but the listed users. There is no server-side contacts
//    graph, so a "contacts" audience cannot be evaluated server-side
//    and is deliberately NOT offered — a picker that writes a field
//    nothing enforces would be a fake control.
// ---------------------------------------------------------------------------

internal enum class StatusAudienceChoice(val label: String, val description: String) {
    EVERYONE("Everyone", "Anyone on Flopram can see this status"),
    ONLY("Only these people", "Only the people you pick can see this status"),
    EXCEPT("Everyone except…", "Everyone can see this status except the people you pick")
}

internal data class StatusAudience(
    val choice: StatusAudienceChoice = StatusAudienceChoice.EVERYONE,
    val userIds: List<String> = emptyList()
) {
    fun toRequestJson(): JSONObject = JSONObject()
        .put("audience", choice.name.lowercase())
        .put("audienceUserIds", JSONArray(userIds))

    fun summary(): String = when (choice) {
        StatusAudienceChoice.EVERYONE -> "Everyone"
        StatusAudienceChoice.ONLY -> if (userIds.size == 1) "Only 1 person" else "Only ${userIds.size} people"
        StatusAudienceChoice.EXCEPT -> if (userIds.size == 1) "Everyone except 1 person" else "Everyone except ${userIds.size} people"
    }

    companion object {
        fun fromJson(item: JSONObject): StatusAudience {
            val choice = when (item.optString("audience").lowercase()) {
                "only" -> StatusAudienceChoice.ONLY
                "except" -> StatusAudienceChoice.EXCEPT
                else -> StatusAudienceChoice.EVERYONE
            }
            val ids = ArrayList<String>()
            runCatching {
                val raw = item.opt("audienceUserIds")
                val array = when (raw) {
                    is JSONArray -> raw
                    is String -> runCatching { JSONArray(raw) }.getOrNull() ?: JSONArray()
                    else -> JSONArray()
                }
                for (i in 0 until array.length()) {
                    val id = array.optString(i)
                    if (id.isNotBlank()) ids.add(id)
                }
            }
            return StatusAudience(choice, ids)
        }
    }
}

/**
 * Audience picker used by the status composer. [contacts] is the
 * already-loaded contact list (MainActivity passes it through
 * UpdatesScreen); the picker never invents users. Returns the chosen
 * audience on confirm; dismiss leaves the previous choice untouched.
 */
@Composable
internal fun StatusAudiencePicker(
    contacts: List<NativeContact>,
    initial: StatusAudience,
    onDismiss: () -> Unit,
    onConfirm: (StatusAudience) -> Unit
) {
    var choice by remember { mutableStateOf(initial.choice) }
    var selected by remember { mutableStateOf(initial.userIds.toSet()) }
    var query by remember { mutableStateOf("") }
    val needsPeople = choice != StatusAudienceChoice.EVERYONE
    val visible = remember(contacts, query) {
        val q = query.trim()
        if (q.isEmpty()) contacts else contacts.filter { it.username.contains(q, ignoreCase = true) }
    }
    FlopramDialog(
        title = "Who can see this status",
        onDismissRequest = onDismiss,
        confirmLabel = "Done",
        onConfirm = { onConfirm(StatusAudience(choice, if (needsPeople) selected.toList() else emptyList())) },
        confirmEnabled = !needsPeople || selected.isNotEmpty(),
        modifier = androidx.compose.ui.Modifier.fillMaxWidth(0.94f)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                "This only narrows who sees this one status. Your account setting (Settings → Privacy → Status) still applies to statuses you post without a choice here.",
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp
            )
            StatusAudienceChoice.entries.forEach { option ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                        .background(if (choice == option) FlopramPalette.primary.copy(alpha = 0.18f) else FlopramPalette.surface)
                        .border(
                            1.dp,
                            if (choice == option) FlopramPalette.primary else FlopramPalette.divider,
                            RoundedCornerShape(14.dp)
                        )
                        .clickable { choice = option }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        when (option) {
                            StatusAudienceChoice.EVERYONE -> Icons.Filled.Public
                            StatusAudienceChoice.ONLY -> Icons.Filled.Group
                            StatusAudienceChoice.EXCEPT -> Icons.Filled.PersonOff
                        },
                        contentDescription = null,
                        tint = if (choice == option) FlopramPalette.accent else FlopramPalette.textSecondary,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(option.label, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(option.description, color = FlopramPalette.textSecondary, fontSize = 12.sp)
                    }
                    if (choice == option) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(18.dp))
                    }
                }
            }
            if (needsPeople) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("Search contacts…", color = FlopramPalette.textSecondary) },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                    singleLine = true,
                    shape = FlopramFieldShape
                )
                if (visible.isEmpty()) {
                    Text(
                        if (contacts.isEmpty()) "No contacts to pick from yet." else "No contacts match \"$query\".",
                        color = FlopramPalette.textSecondary,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        textAlign = TextAlign.Center
                    )
                } else {
                    LazyColumn(Modifier.heightIn(max = 260.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        items(visible, key = { it.id }) { contact ->
                            val picked = contact.id in selected
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                    .clickable {
                                        selected = if (picked) selected - contact.id else selected + contact.id
                                    }
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                FlopramAvatar(contact.avatar, contact.username, size = 36.dp)
                                Spacer(Modifier.width(10.dp))
                                Text(
                                    contact.username,
                                    color = FlopramPalette.textPrimary,
                                    fontSize = 14.sp,
                                    modifier = Modifier.weight(1f),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Box(
                                    Modifier.size(22.dp).clip(CircleShape)
                                        .background(if (picked) FlopramPalette.primary else Color.Transparent)
                                        .border(1.dp, if (picked) FlopramPalette.primary else FlopramPalette.divider, CircleShape),
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (picked) {
                                        Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    }
                                }
                            }
                        }
                    }
                }
                if (selected.isEmpty()) {
                    Text(
                        "Pick at least one person for “${choice.label}”.",
                        color = FlopramPalette.warning,
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}

/** Age label ("now", "5m ago", "2h ago", "1d ago") — same values as the private statusAge() in FlopramMainShell.kt, duplicated here because that one is file-private. */
internal fun statusPhase4Age(createdAt: String): String {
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

// ---------------------------------------------------------------------------
// 3. 24 h expiry display. The server sets expiresAt = createdAt + 24 h
//    (statuses.ts:80, groupStatuses.ts POST). Group rows created before
//    the field existed have expiresAt NULL; the client then computes
//    createdAt + 24 h as the display value, matching the list route's
//    "NULL = unexpired" rule.
// ---------------------------------------------------------------------------

/** Milliseconds until [expiresAt] (or createdAt + 24 h when null/blank); null when already expired. */
internal fun statusMillisUntilExpiry(createdAt: String, expiresAt: String?): Long? {
    return runCatching {
        val expiry = if (!expiresAt.isNullOrBlank()) {
            java.time.Instant.parse(expiresAt)
        } else {
            java.time.Instant.parse(createdAt).plus(java.time.Duration.ofHours(24))
        }
        val remaining = java.time.Duration.between(java.time.Instant.now(), expiry).toMillis()
        if (remaining <= 0) null else remaining
    }.getOrNull()
}

/** "expires in 23h 12m" / "expires in 45m" / "expires in 30s". Empty when the time cannot be parsed. */
internal fun statusExpiryLabel(createdAt: String, expiresAt: String?): String {
    val remaining = statusMillisUntilExpiry(createdAt, expiresAt) ?: return ""
    val minutes = remaining / 60_000
    return when {
        minutes < 1 -> "expires in ${remaining / 1000}s"
        minutes < 60 -> "expires in ${minutes}m"
        else -> "expires in ${minutes / 60}h ${minutes % 60}m"
    }
}

// ---------------------------------------------------------------------------
// 4. Animated per-segment progress. The old viewer drew static segments
//    (filled up to the current index). This animates the current segment
//    0 → 1 over [durationMs] and calls [onFinished] once; pausing (viewer
//    dialogs open, reply being typed) freezes the animation and resumes
//    with the remaining time instead of restarting.
// ---------------------------------------------------------------------------

@Composable
internal fun StatusProgressSegments(
    total: Int,
    currentIndex: Int,
    durationMs: Long,
    paused: Boolean,
    onFinished: () -> Unit,
    modifier: Modifier = Modifier
) {
    if (total <= 0) return
    val progress = remember(currentIndex) { Animatable(0f) }
    LaunchedEffect(currentIndex, paused) {
        if (paused) {
            progress.stop()
            return@LaunchedEffect
        }
        val remaining = (durationMs * (1f - progress.value)).toLong().coerceAtLeast(1L)
        progress.animateTo(1f, tween(durationMillis = remaining.toInt(), easing = LinearEasing))
        onFinished()
    }
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        for (segment in 0 until total) {
            val fraction = when {
                segment < currentIndex -> 1f
                segment == currentIndex -> progress.value
                else -> 0f
            }
            Box(
                Modifier.weight(1f).height(3.dp).clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.28f))
            ) {
                Box(
                    Modifier.fillMaxWidth(fraction).height(3.dp).clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.95f))
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 5. Heart burst. The burst is a visual cue only: it plays when the
//    server-confirmed [liked] state flips false → true (see
//    StatusLikeButton). The filled heart and the count always come from
//    the server's {liked, count} response — never from local state.
// ---------------------------------------------------------------------------

private val heartBurstOffsets = listOf(
    -34f to -78f, 26f to -92f, -8f to -104f, 48f to -66f,
    -52f to -58f, 10f to -84f, 38f to -100f
)

internal class StatusHeartBurstState {
    var burstId by mutableStateOf(0)
        private set

    fun burst() {
        burstId++
    }
}

@Composable
internal fun rememberStatusHeartBurstState(): StatusHeartBurstState = remember { StatusHeartBurstState() }

@Composable
internal fun StatusHeartBurst(
    state: StatusHeartBurstState,
    modifier: Modifier = Modifier
) {
    val burstId = state.burstId
    if (burstId == 0) return
    Box(modifier, contentAlignment = Alignment.Center) {
        heartBurstOffsets.forEachIndexed { index, (dx, dy) ->
            key(burstId, index) {
                val scale = remember { Animatable(0.4f) }
                val alpha = remember { Animatable(1f) }
                val offsetY = remember { Animatable(0f) }
                val offsetX = remember { Animatable(0f) }
                LaunchedEffect(burstId) {
                    launch { offsetY.animateTo(dy, tween(700, easing = FastOutSlowInEasing)) }
                    launch { offsetX.animateTo(dx, tween(700, easing = FastOutSlowInEasing)) }
                    launch {
                        scale.animateTo(1.15f, tween(180, easing = FastOutSlowInEasing))
                        scale.animateTo(0.9f, tween(140))
                    }
                    launch {
                        kotlinx.coroutines.delay(180)
                        alpha.animateTo(0f, tween(520))
                    }
                }
                Icon(
                    Icons.Filled.Favorite,
                    contentDescription = null,
                    tint = Color(0xFFFF6B88),
                    modifier = Modifier.size(18.dp)
                        .offset { IntOffset(offsetX.value.roundToInt(), offsetY.value.roundToInt()) }
                        .graphicsLayerCompat(scale.value, alpha.value)
                )
            }
        }
    }
}

/** Scale + fade for a burst particle, via the standard graphics layer. */
private fun Modifier.graphicsLayerCompat(scale: Float, alpha: Float): Modifier =
    this.graphicsLayer {
        scaleX = scale
        scaleY = scale
        this.alpha = alpha
    }

/**
 * Like button whose visual state is server-owned: [liked] and
 * [likeCount] come from the {liked, count} response. The burst fires
 * only when the server flips the state to liked; a failed request
 * leaves the heart unfilled and plays no burst.
 */
@Composable
internal fun StatusLikeButton(
    liked: Boolean,
    likeCount: Int,
    busy: Boolean,
    onLike: () -> Unit,
    modifier: Modifier = Modifier
) {
    val burst = rememberStatusHeartBurstState()
    var wasLiked by remember { mutableStateOf(liked) }
    LaunchedEffect(liked) {
        if (liked && !wasLiked) burst.burst()
        wasLiked = liked
    }
    Box(modifier, contentAlignment = Alignment.Center) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = onLike,
                enabled = !busy,
                modifier = Modifier.size(40.dp).clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.1f))
            ) {
                Icon(
                    if (liked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                    contentDescription = if (liked) "Unlike status" else "Like status",
                    tint = if (liked) Color(0xFFFF6B88) else Color.White,
                    modifier = Modifier.size(19.dp)
                )
            }
            if (likeCount > 0) {
                Spacer(Modifier.width(4.dp))
                Text("$likeCount", color = Color.White, fontSize = 12.sp)
            }
        }
        StatusHeartBurst(burst, Modifier.align(Alignment.Center))
    }
}

// ---------------------------------------------------------------------------
// 6. Swipe between contacts in the full-screen viewer (branch f02e583 /
//    ba12f37 behaviour, re-implemented here). A horizontal drag past
//    ~110dp moves to the adjacent contact's sequence; a short drag
//    snaps back and does nothing. Tap zones are untouched — this only
//    consumes drags.
// ---------------------------------------------------------------------------

internal fun adjacentStatusGroup(
    groups: List<NativeStatusGroup>,
    currentUserId: String?,
    swipeLeft: Boolean
): NativeStatusGroup? {
    if (groups.isEmpty()) return null
    val index = groups.indexOfFirst { it.userId == currentUserId }
    if (index < 0) return null
    val next = if (swipeLeft) index + 1 else index - 1
    return groups.getOrNull(next)
}

/**
 * Wrap the viewer content in this box to get swipe-between-contacts.
 * Drags accumulate until they pass [thresholdPx] (default 320px,
 * ~110dp at ~3x density — tune on-device if it feels stiff); the
 * callback fires once per swipe and the accumulator resets. Vertical
 * scrolling is untouched — only horizontal drags are read.
 */
@Composable
internal fun StatusContactSwipeBox(
    onSwipeLeft: () -> Unit,
    onSwipeRight: () -> Unit,
    modifier: Modifier = Modifier,
    thresholdPx: Float = 320f,
    content: @Composable () -> Unit
) {
    var accumulated by remember { mutableStateOf(0f) }
    Box(
        modifier.pointerInput(Unit) {
            detectHorizontalDragGestures(
                onDragEnd = { accumulated = 0f },
                onDragCancel = { accumulated = 0f },
                onHorizontalDrag = { _, dragAmount ->
                    accumulated += dragAmount
                    if (accumulated <= -thresholdPx) {
                        accumulated = 0f
                        onSwipeLeft()
                    } else if (accumulated >= thresholdPx) {
                        accumulated = 0f
                        onSwipeRight()
                    }
                }
            )
        }
    ) {
        content()
    }
}

// ---------------------------------------------------------------------------
// 7. Status mute (per-contact). Server: StatusMute rows
//    (statuses.ts, Phase 4). Muted contacts' updates stay out of the
//    "Recent updates" list and the Updates dock dot; they live in the
//    muted section below until unmuted. Muting never deletes anything
//    and never notifies the muted contact.
// ---------------------------------------------------------------------------

@Composable
internal fun StatusMuteDialog(
    username: String,
    isMuted: Boolean,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit
) {
    FlopramDialog(
        title = if (isMuted) "Unmute $username's updates?" else "Mute $username's updates?",
        onDismissRequest = onDismiss,
        confirmLabel = if (isMuted) "Unmute" else "Mute",
        onConfirm = onConfirm,
        confirmEnabled = !busy,
        message = if (isMuted) {
            "$username's status updates will appear in Recent updates again."
        } else {
            "$username's status updates will move to the muted section and won't trigger the Updates dot. $username won't be told."
        }
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (busy) {
                LinearProgressIndicator(
                    modifier = Modifier.fillMaxWidth(),
                    color = FlopramPalette.accent,
                    trackColor = FlopramPalette.surface
                )
            }
            error?.let {
                Text(it, color = FlopramPalette.danger, fontSize = 12.sp)
            }
        }
    }
}

@Composable
internal fun MutedStatusSection(
    mutedGroups: List<NativeStatusGroup>,
    onOpen: (String) -> Unit,
    onUnmute: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    if (mutedGroups.isEmpty()) return
    Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            "MUTED UPDATES",
            color = FlopramPalette.textSecondary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 2.sp,
            modifier = Modifier.padding(start = 6.dp, top = 8.dp, bottom = 2.dp)
        )
        mutedGroups.forEach { group ->
            val latest = group.statuses.firstOrNull()
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                    .background(FlopramPalette.surface)
                    .clickable { onOpen(group.userId) }
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                FlopramAvatar(group.avatar, group.username, size = 46.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        group.username,
                        color = FlopramPalette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        "${group.statuses.size} update" + (if (group.statuses.size == 1) "" else "s") +
                            (latest?.let { " · " + statusPhase4Age(it.createdAt) } ?: ""),
                        color = FlopramPalette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                IconButton(onClick = { onUnmute(group.userId) }) {
                    Icon(Icons.Filled.VolumeOff, contentDescription = "Unmute ${group.username}", tint = FlopramPalette.textSecondary)
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 8. Group-status viewer extras. The old viewer hid the like button for
//    group feeds and showed only "Posted to <group>" for the owner's own
//    group statuses. This panel renders the group equivalents, all
//    backed by the Phase 5 endpoints:
//      POST group-statuses/:id/view, POST group-statuses/:id/like,
//      GET  group-statuses/:id/views, GET group-statuses/:id/likes.
//    The viewers/likers lists are owner-only server-side (403 for
//    anyone else) — the panel only offers them for the owner's own
//    statuses, and shows the server error honestly otherwise.
// ---------------------------------------------------------------------------

@Composable
internal fun GroupStatusViewerPanel(
    status: NativeStatusItem,
    isOwnStatus: Boolean,
    groupTitle: String,
    likeBusy: Boolean,
    onToggleLike: () -> Unit,
    modifier: Modifier = Modifier
) {
    var showViewers by remember(status.id) { mutableStateOf(false) }
    var showLikers by remember(status.id) { mutableStateOf(false) }
    var viewers by remember(status.id) { mutableStateOf(listOf<NativeStatusViewer>()) }
    var likers by remember(status.id) { mutableStateOf(listOf<NativeStatusLiker>()) }
    var loading by remember(status.id) { mutableStateOf(false) }
    var error by remember(status.id) { mutableStateOf<String?>(null) }
    val context = androidx.compose.ui.platform.LocalContext.current

    LaunchedEffect(showViewers, showLikers, status.id) {
        if ((!showViewers && !showLikers) || !isOwnStatus) return@LaunchedEffect
        loading = true
        error = null
        runCatching {
            if (showLikers) {
                likers = StatusPhase4Api.groupLikers(context, status.id)
            } else {
                viewers = StatusPhase4Api.groupViewers(context, status.id)
            }
        }.onFailure { error = it.message ?: "Could not load this list." }
        loading = false
    }

    Column(modifier) {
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
                        Icon(Icons.Filled.Close, contentDescription = "Close list", tint = Color.White.copy(alpha = 0.7f))
                    }
                }
                when {
                    loading -> LinearProgressIndicator(
                        modifier = Modifier.fillMaxWidth(),
                        color = FlopramPalette.accent,
                        trackColor = Color.White.copy(alpha = 0.08f)
                    )
                    error != null -> Text(
                        error ?: "Could not load this list.",
                        color = Color.White.copy(alpha = 0.7f),
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(16.dp)
                    )
                    showLikers && likers.isEmpty() -> Text(
                        "No likes yet",
                        color = Color.White.copy(alpha = 0.5f),
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center,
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
                                Text(statusPhase4Age(liker.createdAt), color = Color.White.copy(alpha = 0.5f), fontSize = 11.sp)
                            }
                        }
                    }
                    viewers.isEmpty() -> Text(
                        "No views yet",
                        color = Color.White.copy(alpha = 0.5f),
                        fontSize = 12.sp,
                        textAlign = TextAlign.Center,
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
                                Text(statusPhase4Age(viewer.createdAt), color = Color.White.copy(alpha = 0.5f), fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (isOwnStatus) {
                Row(
                    Modifier.clip(FlopramPillShape)
                        .background(Color.White.copy(alpha = 0.1f))
                        .clickable { showLikers = false; showViewers = !showViewers }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Filled.Visibility, contentDescription = null, tint = Color.White, modifier = Modifier.size(17.dp))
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
                Spacer(Modifier.width(8.dp))
                Text(
                    "Posted to $groupTitle",
                    color = Color.White.copy(alpha = 0.75f),
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            } else {
                StatusLikeButton(
                    liked = status.liked,
                    likeCount = status.likeCount,
                    busy = likeBusy,
                    onLike = onToggleLike
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 9. Multi-file publish (branch cebc51a behaviour, re-implemented).
//    The server's POST /api/statuses takes ONE file per status
//    (upload.single("media")), so "multi-file publish" means: pick N
//    files, publish each as its own status in order, report per-file
//    success/failure. No server change needed. The first file may
//    carry the composer's text; later files post text-free.
// ---------------------------------------------------------------------------

internal data class StatusPublishResult(
    val uri: Uri,
    val ok: Boolean,
    val error: String? = null
)

/**
 * Publishes [files] one at a time through [publishOne] (the
 * FlopramApi.createStatus call from MainActivity, which already
 * handles large-file upload routing). Returns one result per file in
 * order; a failed file never blocks the rest. [onProgress] reports
 * (done, total) after each file for the progress line.
 */
internal suspend fun publishStatusFiles(
    files: List<Uri>,
    publishOne: suspend (uri: Uri, isFirst: Boolean) -> Unit,
    onProgress: ((done: Int, total: Int) -> Unit)? = null
): List<StatusPublishResult> = buildList {
    files.forEachIndexed { index, uri ->
        val result = runCatching { publishOne(uri, index == 0) }
            .fold(
                onSuccess = { StatusPublishResult(uri, ok = true) },
                onFailure = { StatusPublishResult(uri, ok = false, error = it.message ?: "Could not share this file.") }
            )
        add(result)
        onProgress?.invoke(index + 1, files.size)
    }
}

@Composable
internal fun StatusMultiFilePicker(
    onFilesSelected: (List<Uri>) -> Unit,
    modifier: Modifier = Modifier
) {
    var selected by remember { mutableStateOf(listOf<Uri>()) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        val fresh = uris.filterNot { it in selected }
        if (fresh.isNotEmpty()) {
            selected = selected + fresh
            onFilesSelected(selected)
        }
    }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        androidx.compose.material3.OutlinedButton(
            onClick = { picker.launch(arrayOf("image/*", "video/*")) },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp)
        ) {
            Icon(Icons.Filled.Image, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(if (selected.isEmpty()) "Add photos or videos" else "Add more photos or videos")
        }
        if (selected.isNotEmpty()) {
            Text(
                "${selected.size} file" + (if (selected.size == 1) "" else "s") +
                    " selected — each will be shared as its own status, in order.",
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp
            )
            LazyColumn(Modifier.heightIn(max = 220.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(selected, key = { it.toString() }) { uri ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(FlopramPalette.surface)
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        val mime = runCatching { context.contentResolver.getType(uri) }.getOrNull()
                        Box(
                            Modifier.size(44.dp).clip(RoundedCornerShape(10.dp))
                                .background(FlopramPalette.elevatedSurface),
                            contentAlignment = Alignment.Center
                        ) {
                            if (mime?.startsWith("video/") == true) {
                                Icon(Icons.Filled.Videocam, contentDescription = null, tint = FlopramPalette.textSecondary)
                            } else {
                                AsyncImage(
                                    model = uri,
                                    contentDescription = "Selected status media",
                                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                    modifier = Modifier.size(44.dp).clip(RoundedCornerShape(10.dp))
                                )
                            }
                        }
                        Spacer(Modifier.width(10.dp))
                        Text(
                            uri.lastPathSegment ?: "Media",
                            color = FlopramPalette.textPrimary,
                            fontSize = 13.sp,
                            modifier = Modifier.weight(1f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        IconButton(onClick = {
                            selected = selected - uri
                            onFilesSelected(selected)
                        }) {
                            Icon(Icons.Filled.Close, contentDescription = "Remove file", tint = FlopramPalette.textSecondary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun StatusPublishProgress(
    done: Int,
    total: Int,
    failures: List<StatusPublishResult>,
    modifier: Modifier = Modifier
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (done < total) {
            Text(
                "Sharing $done of $total…",
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp
            )
            LinearProgressIndicator(
                progress = done.toFloat() / total.coerceAtLeast(1),
                modifier = Modifier.fillMaxWidth(),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
        } else if (failures.isNotEmpty()) {
            Text(
                "${total - failures.size} of $total shared. ${failures.size} failed:",
                color = FlopramPalette.textPrimary,
                fontSize = 12.sp
            )
            failures.forEach { failure ->
                Text(
                    "• ${failure.error ?: "Could not share this file."}",
                    color = FlopramPalette.danger,
                    fontSize = 12.sp
                )
            }
        } else if (total > 0) {
            Text("All $total shared.", color = FlopramPalette.success, fontSize = 12.sp)
        }
    }
}

// ---------------------------------------------------------------------------
// 10. Group-status parsing. The Phase 5 list route returns the real
//     flags (viewed / liked / _count.views / _count.likes / expiresAt);
//     the old parseGroupStatusFeeds hard-coded viewed=false, liked=false
//     and 0 counts. MainActivity's parseGroupStatusFeeds should call
//     this per row (see log §8, snippet S-6).
// ---------------------------------------------------------------------------

internal fun parseGroupStatusItem(item: JSONObject): NativeStatusItem? {
    val id = item.optString("id")
    if (id.isBlank()) return null
    val author = item.optJSONObject("user") ?: JSONObject()
    val authorId = item.optString("userId").ifBlank { author.optString("id") }
    val counts = item.optJSONObject("_count") ?: JSONObject()
    val expiresAt = item.optString("expiresAt").takeIf { it.isNotBlank() && it != "null" }
    return NativeStatusItem(
        id = id,
        text = item.optString("text").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
        mediaUrl = item.optString("mediaUrl").takeIf { it.isNotBlank() && it != "null" },
        mediaType = item.optString("mediaType").takeIf { it.isNotBlank() && it != "null" },
        backgroundColor = item.optString("backgroundColor", "#16A34A"),
        createdAt = item.optString("createdAt"),
        viewed = item.optBoolean("viewed", false),
        liked = item.optBoolean("liked", false),
        likeCount = counts.optInt("likes", 0),
        viewCount = counts.optInt("views", 0),
        authorId = authorId,
        authorName = author.optString("username").ifBlank { "Flopram user" },
        authorAvatar = author.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
    )
}

/** Expiry the UI should display for a group-status row (null = pre-4.4.6 row, computed from createdAt). */
internal fun groupStatusExpiresAt(item: JSONObject): String? =
    item.optString("expiresAt").takeIf { it.isNotBlank() && it != "null" }

// ---------------------------------------------------------------------------
// 11. Chat-list status rings (branch 0b67450 / 02d4ce3 behaviour).
//    The chat list renders StatusAvatar(…, viewed = true) for every chat,
//    so no ring ever shows. Pass viewed = statusRingViewed(chat.peerId,
//    statusGroups) instead: false (accent ring) when that contact has
//    an unviewed status, true (dim ring) otherwise.
// ---------------------------------------------------------------------------

internal fun statusRingViewed(userId: String?, groups: List<NativeStatusGroup>): Boolean {
    if (userId.isNullOrBlank()) return true
    val group = groups.firstOrNull { it.userId == userId } ?: return true
    return group.allViewed
}

/** User ids with at least one unviewed status — drives the Updates dock dot (muted users excluded). */
internal fun unviewedStatusUserIds(groups: List<NativeStatusGroup>, mutedUserIds: Set<String>): Set<String> =
    groups.filter { !it.isMine && !it.allViewed && it.userId !in mutedUserIds }
        .map { it.userId }.toSet()
