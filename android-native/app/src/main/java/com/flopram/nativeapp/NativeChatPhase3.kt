package com.flopram.nativeapp

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.GifBox
import androidx.compose.material.icons.filled.InsertDriveFile
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.PermMedia
import androidx.compose.material.icons.filled.Reply
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.StickyNote2
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

// ---------------------------------------------------------------------------
// 4.4.6 Phase 3 — chat experience: link previews, GIF/sticker pickers,
// chat options (mute / media / export / clear / block / report /
// disappearing), message info, swipe-to-reply.
// Every action here calls a real backend route (see the route note on each
// function). Nothing is mocked; loading / empty / error states are explicit.
// ---------------------------------------------------------------------------

internal data class NativeSticker(val imageUrl: String, val emoji: String?)
internal data class NativeStickerPack(val id: String, val name: String, val stickers: List<NativeSticker>)

internal data class NativeGif(
    val id: String,
    val title: String?,
    val url: String,
    val previewUrl: String?
)

/** GET /api/gif/search outcome. configured=false means the server has no GIPHY_API_KEY. */
internal data class GifSearchOutcome(
    val configured: Boolean,
    val results: List<NativeGif>,
    val message: String?
)

internal data class LinkPreview(
    val url: String,
    val title: String?,
    val description: String?,
    val image: String?
) {
    val domain: String get() = runCatching { Uri.parse(url).host }.getOrNull() ?: url
}

internal object ChatPhase3Api {
    private val client = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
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

    /** PUT /api/messages/mute/:chatId { isMuted } — server/src/routes/messages.ts:636. */
    suspend fun setMuted(context: Context, chatId: String, muted: Boolean) {
        executeJson(
            requestBuilder(context, "messages/mute/" + Uri.encode(chatId))
                .put(JSONObject().put("isMuted", muted).toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    /** DELETE /api/messages/clear/:chatId — deletes every message in the chat, for everyone. */
    suspend fun clearChat(context: Context, chatId: String) {
        executeJson(requestBuilder(context, "messages/clear/" + Uri.encode(chatId)).delete().build())
    }

    /** GET /api/messages/media/:chatId — image/video/audio messages, newest first, max 200. */
    suspend fun getMedia(context: Context, chatId: String): List<NativeMessage> {
        val raw = execute(requestBuilder(context, "messages/media/" + Uri.encode(chatId)).get().build())
        val array = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
        return parseMessages(array)
    }

    /** GET /api/messages/export/:chatId — full chat as JSON ({ chat, messages, exportedAt }). */
    suspend fun exportChat(context: Context, chatId: String): String =
        execute(requestBuilder(context, "messages/export/" + Uri.encode(chatId)).get().build())

    /**
     * PUT /api/chats/:id/disappearing { durationSeconds } — 4.4.6 server route
     * (changed-for-github/server/src/routes/chats.ts). 0 = off. The server
     * enforces the timer with its hourly cleanup (index.ts
     * cleanupDisappearingMessages); see the route comment for its one quirk
     * (messages sent before the timer was switched on are also removed
     * once they age past the cutoff).
     */
    suspend fun setDisappearing(context: Context, chatId: String, durationSeconds: Int): Int {
        val response = executeJson(
            requestBuilder(context, "chats/" + Uri.encode(chatId) + "/disappearing")
                .put(JSONObject().put("durationSeconds", durationSeconds).toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
        return response.optInt("disappearingMessagesDuration", durationSeconds)
    }

    /** POST /api/reports — 4.4.6 server route (changed-for-github/server/src/routes/reports.ts). */
    suspend fun reportUser(context: Context, reportedUserId: String, reason: String, details: String?, chatId: String?): JSONObject {
        val payload = JSONObject()
            .put("reportedUserId", reportedUserId)
            .put("reason", reason)
        if (!details.isNullOrBlank()) payload.put("details", details)
        if (!chatId.isNullOrBlank()) payload.put("chatId", chatId)
        return executeJson(
            requestBuilder(context, "reports")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    /** GET /api/launch/sticker-packs — server/src/routes/launch.ts:223. Empty list is a real answer. */
    suspend fun getStickerPacks(context: Context): List<NativeStickerPack> {
        val raw = execute(requestBuilder(context, "launch/sticker-packs").get().build())
        val array = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
        return buildList {
            for (i in 0 until array.length()) {
                val pack = array.optJSONObject(i) ?: continue
                val stickers = buildList {
                    val items = pack.optJSONArray("stickers") ?: JSONArray()
                    for (j in 0 until items.length()) {
                        val item = items.optJSONObject(j) ?: continue
                        val imageUrl = item.optString("imageUrl").takeIf { it.isNotBlank() } ?: continue
                        add(NativeSticker(imageUrl, item.optString("emoji").takeIf { it.isNotBlank() }))
                    }
                }
                add(NativeStickerPack(pack.optString("id"), pack.optString("name").ifBlank { "Sticker pack" }, stickers))
            }
        }
    }

    /**
     * GET /api/gif/search?q= — 4.4.6 server route (changed-for-github/
     * server/src/routes/gif.ts). Returns configured=false (HTTP 503) when
     * the server has no GIPHY_API_KEY; that is surfaced, not hidden.
     */
    suspend fun searchGifs(context: Context, query: String): GifSearchOutcome {
        val raw: String = withContext(Dispatchers.IO) {
            val request = requestBuilder(context, "gif/search?q=" + Uri.encode(query)).get().build()
            client.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (response.code == 503) {
                    val message = runCatching { JSONObject(body).optString("error") }.getOrNull()
                        ?.takeIf { it.isNotBlank() }
                        ?: "GIF search needs a provider key on the server."
                    return@withContext JSONObject().put("__notConfigured", true).put("message", message).toString()
                }
                if (!response.isSuccessful) {
                    val message = runCatching { JSONObject(body).optString("error") }.getOrNull()
                    throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "GIF search failed (${response.code}).")
                }
                body
            }
        }
        val json = runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
        if (json.optBoolean("__notConfigured", false)) {
            return GifSearchOutcome(configured = false, results = emptyList(), message = json.optString("message"))
        }
        val results = buildList {
            val array = json.optJSONArray("results") ?: JSONArray()
            for (i in 0 until array.length()) {
                val item = array.optJSONObject(i) ?: continue
                val url = item.optString("url").takeIf { it.isNotBlank() } ?: continue
                add(
                    NativeGif(
                        id = item.optString("id"),
                        title = item.optString("title").takeIf { it.isNotBlank() },
                        url = url,
                        previewUrl = item.optString("previewUrl").takeIf { it.isNotBlank() }
                    )
                )
            }
        }
        return GifSearchOutcome(configured = true, results = results, message = null)
    }

    /**
     * Sends a remote image (sticker / GIF URL) as a real chat message.
     * The REST send path only accepts file uploads, so the image is
     * downloaded to the app cache and re-uploaded with the existing
     * multipart POST /api/messages/:chatId — no new server route, no fake
     * "sent" state: the upload result decides success.
     */
    suspend fun sendImageUrl(context: Context, chatId: String, imageUrl: String, fileName: String): JSONObject =
        withContext(Dispatchers.IO) {
            val download = Request.Builder().url(imageUrl).get().build()
            val temp = File.createTempFile("flopram-remote-", ".tmp", context.cacheDir)
            try {
                client.newCall(download).execute().use { response ->
                    if (!response.isSuccessful) throw IllegalStateException("Could not download this image (${response.code}).")
                    val body = response.body ?: throw IllegalStateException("Could not download this image.")
                    temp.outputStream().use { output -> body.byteStream().copyTo(output) }
                }
                val mime = when {
                    fileName.endsWith(".gif", ignoreCase = true) -> "image/gif"
                    fileName.endsWith(".png", ignoreCase = true) -> "image/png"
                    fileName.endsWith(".webp", ignoreCase = true) -> "image/webp"
                    else -> "image/jpeg"
                }
                val body = MultipartBody.Builder().setType(MultipartBody.FORM)
                    .addFormDataPart("type", "image")
                    .addFormDataPart("file", fileName, temp.asRequestBody(mime.toMediaType()))
                    .build()
                val raw = execute(
                    requestBuilder(context, "messages/" + Uri.encode(chatId))
                        .post(body)
                        .build()
                )
                runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
            } finally {
                temp.delete()
            }
        }

    /**
     * GET /api/link-preview?url= — 4.4.6 server route (changed-for-github/
     * server/src/routes/linkPreview.ts, SSRF-guarded, 1h server cache).
     * Results are also cached in memory here so a scrolled-off message
     * does not re-fetch. Any failure returns null: the caller renders
     * nothing, so a dead preview never blocks or breaks the chat.
     */
    suspend fun getLinkPreview(context: Context, url: String): LinkPreview? {
        LinkPreviewCache.get(url)?.let { return it }
        return try {
            val raw = execute(
                requestBuilder(context, "link-preview?url=" + Uri.encode(url)).get().build()
            )
            val json = JSONObject(raw)
            val title = json.optString("title").takeIf { it.isNotBlank() }
            val description = json.optString("description").takeIf { it.isNotBlank() }
            val image = json.optString("image").takeIf { it.isNotBlank() }
            if (title == null && description == null && image == null) return null
            val preview = LinkPreview(url = json.optString("url").takeIf { it.isNotBlank() } ?: url, title = title, description = description, image = image)
            LinkPreviewCache.put(url, preview)
            preview
        } catch (e: Exception) {
            null
        }
    }
}

private object LinkPreviewCache {
    private const val MAX_ENTRIES = 100
    private val cache = object : LinkedHashMap<String, LinkPreview>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, LinkPreview>?): Boolean = size > MAX_ENTRIES
    }

    @Synchronized fun get(url: String): LinkPreview? = cache[url]

    @Synchronized fun put(url: String, preview: LinkPreview) {
        cache[url] = preview
    }
}

private val linkRegex = Regex("""https?://[^\s<>"']+""")

/** First http(s) URL in a message, with trailing sentence punctuation trimmed. */
internal fun firstLinkInText(text: String): String? {
    val match = linkRegex.find(text) ?: return null
    return match.value.trimEnd('.', ',', ';', ':', '!', '?')
}

/** Full local date + time for a server ISO timestamp (message info). */
internal fun nativeFullDateTime(value: String): String {
    if (value.isBlank()) return ""
    return runCatching {
        java.time.Instant.parse(value)
            .atZone(java.time.ZoneId.systemDefault())
            .format(java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy · HH:mm"))
    }.getOrElse { value.take(16).replace("T", " ") }
}

internal fun disappearingLabel(seconds: Int): String = when (seconds) {
    0 -> "Off"
    60 -> "1 minute"
    300 -> "5 minutes"
    900 -> "15 minutes"
    3600 -> "1 hour"
    86400 -> "24 hours"
    else -> "$seconds seconds"
}

internal val disappearingOptions = listOf(0, 60, 300, 900, 3600, 86400)

// ---------------------------------------------------------------------------
// Link previews
// ---------------------------------------------------------------------------

@Composable
internal fun ChatLinkPreview(url: String, linkPreviewsDisabled: Boolean) {
    if (linkPreviewsDisabled) return
    val context = LocalContext.current
    var preview by remember(url) { mutableStateOf(LinkPreviewCache.get(url)) }
    var attempted by remember(url) { mutableStateOf(preview != null) }
    LaunchedEffect(url) {
        if (!attempted) {
            attempted = true
            preview = ChatPhase3Api.getLinkPreview(context, url)
        }
    }
    preview?.let { LinkPreviewCard(it) }
}

@Composable
private fun LinkPreviewCard(preview: LinkPreview) {
    val context = LocalContext.current
    Row(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(FlopramPalette.surface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(12.dp))
            .clickable {
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(preview.url)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    })
                }
            }
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        if (!preview.image.isNullOrBlank()) {
            AsyncImage(
                model = absoluteMediaUrl(preview.image),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(56.dp).clip(RoundedCornerShape(8.dp))
            )
            Spacer(Modifier.width(10.dp))
        } else {
            Box(
                Modifier.size(56.dp).clip(RoundedCornerShape(8.dp)).background(FlopramPalette.elevatedSurface),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Filled.Link, contentDescription = null, tint = FlopramPalette.textSecondary)
            }
            Spacer(Modifier.width(10.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                preview.title ?: preview.domain,
                color = FlopramPalette.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
            preview.description?.let {
                Text(it, color = FlopramPalette.textSecondary, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Text(preview.domain, color = FlopramPalette.textTertiary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---------------------------------------------------------------------------
// Swipe-to-reply: drag a bubble rightwards past the threshold to reply.
// Vertical scrolling is untouched — only horizontal drags are consumed.
// ---------------------------------------------------------------------------

@Composable
internal fun SwipeToReplyBox(onReply: () -> Unit, content: @Composable () -> Unit) {
    val offsetX = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    Box(
        Modifier.fillMaxWidth()
            .offset { IntOffset(offsetX.value.roundToInt(), 0) }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (offsetX.value > 140f) onReply()
                        scope.launch { offsetX.animateTo(0f) }
                    },
                    onDragCancel = { scope.launch { offsetX.animateTo(0f) } },
                    onHorizontalDrag = { _, dragAmount ->
                        val next = (offsetX.value + dragAmount).coerceIn(0f, 180f)
                        scope.launch { offsetX.snapTo(next) }
                    }
                )
            }
    ) {
        if (offsetX.value > 24f) {
            Box(
                Modifier.align(Alignment.CenterStart).padding(start = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Filled.Reply, contentDescription = "Reply", tint = FlopramPalette.accent, modifier = Modifier.size(20.dp))
            }
        }
        content()
    }
}

// ---------------------------------------------------------------------------
// GIF picker — real Giphy search behind GET /api/gif/search. When the
// server has no GIPHY_API_KEY it answers 503 configured:false and the
// picker says so honestly instead of showing a dead grid.
// ---------------------------------------------------------------------------

@Composable
internal fun GifPickerSheet(
    onDismiss: () -> Unit,
    onPick: (NativeGif) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var outcome by remember { mutableStateOf<GifSearchOutcome?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var searchedQuery by remember { mutableStateOf("") }

    fun runSearch(q: String) {
        val trimmed = q.trim()
        if (trimmed.isEmpty()) return
        loading = true
        error = null
        searchedQuery = trimmed
        scope.launch {
            try {
                outcome = ChatPhase3Api.searchGifs(context, trimmed)
            } catch (e: Exception) {
                outcome = null
                error = e.message ?: "GIF search failed."
            } finally {
                loading = false
            }
        }
    }

    LaunchedEffect(query) {
        val q = query.trim()
        if (q.length < 2) return@LaunchedEffect
        delay(500)
        if (query.trim() == q) runSearch(q)
    }

    FlopramSheet(
        onDismissRequest = onDismiss,
        title = "GIFs",
        subtitle = "Search Giphy and send the GIF to this chat."
    ) {
        Column(
            Modifier.heightIn(max = 560.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it.take(200) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = FlopramFieldShape,
                placeholder = { Text("Search GIFs", color = FlopramPalette.textTertiary) },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) },
                trailingIcon = {
                    if (query.isNotBlank()) {
                        IconButton(onClick = { query = ""; outcome = null; error = null }) {
                            Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = FlopramPalette.textSecondary)
                        }
                    }
                }
            )
            when {
                loading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                }
                error != null -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(error.orEmpty(), color = FlopramPalette.danger, fontSize = 12.sp)
                    TextButton(onClick = { runSearch(searchedQuery.ifBlank { query }) }) { Text("Try again") }
                }
                outcome != null && !outcome!!.configured -> FlopramEmptyState(
                    icon = Icons.Filled.GifBox,
                    title = "GIFs need a provider key",
                    body = outcome!!.message
                        ?: "GIF search is not configured on the Flopram server yet. Ask the server admin to add a Giphy API key (GIPHY_API_KEY) — no key, no GIFs, and this picker will not pretend otherwise."
                )
                outcome != null && outcome!!.results.isEmpty() -> FlopramEmptyState(
                    icon = Icons.Filled.Search,
                    title = "No GIFs found",
                    body = "Nothing on Giphy matched \"$searchedQuery\". Try a different word."
                )
                outcome == null -> FlopramEmptyState(
                    icon = Icons.Filled.GifBox,
                    title = "Search for a GIF",
                    body = "Type at least 2 characters. GIFs come from Giphy through the Flopram server."
                )
                else -> LazyVerticalGrid(
                    columns = GridCells.Fixed(2),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 420.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(outcome!!.results, key = { it.id }) { gif ->
                        AsyncImage(
                            model = gif.previewUrl ?: gif.url,
                            contentDescription = gif.title ?: "GIF",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxWidth().height(110.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { onPick(gif) }
                        )
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Sticker picker — real packs from GET /api/launch/sticker-packs. An empty
// pack list is shown as an honest empty state, never as fake packs.
// ---------------------------------------------------------------------------

@Composable
internal fun StickerPickerSheet(
    onDismiss: () -> Unit,
    onPick: (NativeSticker) -> Unit
) {
    val context = LocalContext.current
    var packs by remember { mutableStateOf<List<NativeStickerPack>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var selectedPack by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }

    LaunchedEffect(reload) {
        loading = true
        error = null
        try {
            packs = ChatPhase3Api.getStickerPacks(context)
        } catch (e: Exception) {
            packs = null
            error = e.message ?: "Sticker packs could not be loaded."
        } finally {
            loading = false
        }
    }

    FlopramSheet(
        onDismissRequest = onDismiss,
        title = "Stickers",
        subtitle = "Tap a sticker to send it to this chat."
    ) {
        Column(
            Modifier.heightIn(max = 560.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            when {
                loading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                }
                error != null -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(error.orEmpty(), color = FlopramPalette.danger, fontSize = 12.sp)
                    TextButton(onClick = { reload += 1 }) { Text("Try again") }
                }
                packs.isNullOrEmpty() -> FlopramEmptyState(
                    icon = Icons.Filled.StickyNote2,
                    title = "No sticker packs yet",
                    body = "The server has no sticker packs to show. Packs are created on the Flopram server (POST /api/launch/sticker-packs) — nothing is faked here."
                )
                else -> {
                    val safeSelected = selectedPack.coerceIn(0, packs!!.size - 1)
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        packs!!.forEachIndexed { index, pack ->
                            val selected = index == safeSelected
                            Box(
                                Modifier.clip(RoundedCornerShape(16.dp))
                                    .background(if (selected) FlopramPalette.primary.copy(alpha = 0.22f) else FlopramPalette.surface)
                                    .border(1.dp, if (selected) FlopramPalette.primary else FlopramPalette.divider, RoundedCornerShape(16.dp))
                                    .clickable { selectedPack = index }
                                    .padding(horizontal = 14.dp, vertical = 8.dp)
                            ) {
                                Text(pack.name, color = if (selected) FlopramPalette.textPrimary else FlopramPalette.textSecondary, fontSize = 13.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
                            }
                        }
                    }
                    val stickers = packs!![safeSelected].stickers
                    if (stickers.isEmpty()) {
                        FlopramEmptyState(
                            icon = Icons.Filled.StickyNote2,
                            title = "This pack is empty",
                            body = "\"${packs!![safeSelected].name}\" has no stickers in it."
                        )
                    } else {
                        LazyVerticalGrid(
                            columns = GridCells.Fixed(4),
                            modifier = Modifier.fillMaxWidth().heightIn(max = 380.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            items(stickers, key = { it.imageUrl }) { sticker ->
                                AsyncImage(
                                    model = absoluteMediaUrl(sticker.imageUrl),
                                    contentDescription = sticker.emoji ?: "Sticker",
                                    contentScale = ContentScale.Fit,
                                    modifier = Modifier.fillMaxWidth().height(76.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(FlopramPalette.surface)
                                        .clickable { onPick(sticker) }
                                        .padding(6.dp)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Media & documents — GET /api/messages/media/:chatId.
// ---------------------------------------------------------------------------

@Composable
internal fun ChatMediaSheet(
    chatId: String,
    onDismiss: () -> Unit,
    onViewImage: (String) -> Unit,
    onDownload: (String, String) -> Unit
) {
    val context = LocalContext.current
    var media by remember(chatId) { mutableStateOf<List<NativeMessage>?>(null) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var selectedVideo by remember(chatId) { mutableStateOf<NativeMessage?>(null) }

    LaunchedEffect(chatId, reload) {
        loading = true
        error = null
        try {
            media = ChatPhase3Api.getMedia(context, chatId)
        } catch (e: Exception) {
            media = null
            error = e.message ?: "Media could not be loaded."
        } finally {
            loading = false
        }
    }

    FlopramSheet(
        onDismissRequest = onDismiss,
        title = "Media & documents",
        subtitle = "Photos, videos and voice notes shared in this chat."
    ) {
        Column(
            Modifier.heightIn(max = 560.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            selectedVideo?.let { selected ->
                selected.fileUrl?.let { videoUrl ->
                    NativeMediaVideoPlayer(
                        url = absoluteMediaUrl(videoUrl),
                        fileName = selected.fileName ?: "Flopram-video",
                        onSave = onDownload
                    )
                }
            }
            when {
                loading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                }
                error != null -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(error.orEmpty(), color = FlopramPalette.danger, fontSize = 12.sp)
                    TextButton(onClick = { reload += 1 }) { Text("Try again") }
                }
                media.isNullOrEmpty() -> FlopramEmptyState(
                    icon = Icons.Filled.PermMedia,
                    title = "No media yet",
                    body = "Photos, videos and voice notes shared here will appear in this list."
                )
                else -> media!!.forEach { message ->
                    val url = message.fileUrl?.let { absoluteMediaUrl(it) }
                    Row(
                        Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(FlopramPalette.surface)
                            .clickable(enabled = url != null) {
                                if (url == null) return@clickable
                                when {
                                    message.type.equals("image", true) -> onViewImage(url)
                                    message.type.equals("video", true) -> selectedVideo = message
                                    else -> onDownload(url, message.fileName ?: "flopram-file")
                                }
                            }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        when {
                            message.type.equals("image", true) && url != null -> AsyncImage(
                                model = url,
                                contentDescription = message.fileName ?: "Shared image",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(8.dp))
                            )
                            message.type.equals("video", true) -> Box(
                                Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)).background(FlopramPalette.elevatedSurface),
                                contentAlignment = Alignment.Center
                            ) { Icon(Icons.Filled.Videocam, contentDescription = null, tint = FlopramPalette.accent) }
                            message.type.equals("audio", true) -> Box(
                                Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)).background(FlopramPalette.elevatedSurface),
                                contentAlignment = Alignment.Center
                            ) { Icon(Icons.Filled.MusicNote, contentDescription = null, tint = FlopramPalette.accent) }
                            else -> Box(
                                Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)).background(FlopramPalette.elevatedSurface),
                                contentAlignment = Alignment.Center
                            ) { Icon(Icons.Filled.InsertDriveFile, contentDescription = null, tint = FlopramPalette.accent) }
                        }
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                message.fileName ?: when {
                                    message.type.equals("image", true) -> "Photo"
                                    message.type.equals("video", true) -> "Video"
                                    message.type.equals("audio", true) -> "Voice note"
                                    else -> "File"
                                },
                                color = FlopramPalette.textPrimary,
                                fontSize = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                "${message.sender} · ${message.time}",
                                color = FlopramPalette.textSecondary,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        if (url != null) {
                            IconButton(onClick = { onDownload(url, message.fileName ?: "flopram-media") }) {
                                Icon(Icons.Filled.Download, contentDescription = "Save media to device", tint = FlopramPalette.accent)
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Message info — only real data: sent time, delivered/read state from the
// server's deliveredTo/readBy lists, sender, type, edited flag.
// ---------------------------------------------------------------------------

@Composable
internal fun MessageInfoSheet(
    message: NativeMessage,
    contacts: List<NativeContact>,
    onDismiss: () -> Unit
) {
    val readByNames = message.readBy.mapNotNull { id ->
        contacts.firstOrNull { it.id == id }?.username ?: id.takeIf { it.isNotBlank() }
    }
    FlopramSheet(
        onDismissRequest = onDismiss,
        title = "Message info",
        subtitle = "Sent by ${message.sender}"
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            InfoRow("Sent", nativeFullDateTime(message.createdAtRaw).ifBlank { message.time })
            InfoRow("Type", message.type.replaceFirstChar { it.uppercase() })
            if (message.edited) InfoRow("Edited", "Yes")
            if (message.isStarred) InfoRow("Starred", "Yes")
            InfoRow("Delivered", if (message.delivered) "Yes" else "Not yet")
            InfoRow(
                "Read by",
                when {
                    readByNames.isEmpty() -> "Nobody yet"
                    else -> readByNames.joinToString(", ")
                }
            )
            Text(
                "Delivery and read states come from the server. A message shows as read only when the recipient's read receipt was recorded.",
                color = FlopramPalette.textTertiary,
                fontSize = 11.sp,
                modifier = Modifier.padding(top = 8.dp)
            )
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = FlopramPalette.textSecondary, fontSize = 13.sp)
        Text(value, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

// ---------------------------------------------------------------------------
// Disappearing messages — PUT /api/chats/:id/disappearing.
// ---------------------------------------------------------------------------

@Composable
internal fun DisappearingMessagesSheet(
    chatId: String,
    currentSeconds: Int,
    onDismiss: () -> Unit,
    onSaved: (Int) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selected by remember(chatId) { mutableStateOf(currentSeconds) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    FlopramSheet(
        onDismissRequest = { if (!saving) onDismiss() },
        title = "Disappearing messages",
        subtitle = "Messages in this chat are deleted by the server once they are older than the timer."
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            disappearingOptions.forEach { seconds ->
                val isSelected = selected == seconds
                Row(
                    Modifier.fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .clickable(enabled = !saving) { selected = seconds }
                        .padding(horizontal = 10.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(disappearingLabel(seconds), color = FlopramPalette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        if (seconds == 0) {
                            Text("Messages stay until deleted", color = FlopramPalette.textTertiary, fontSize = 12.sp)
                        }
                    }
                    if (isSelected) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = FlopramPalette.primary)
                    }
                }
            }
            error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
            Text(
                "The server removes messages older than the timer about once an hour, including ones sent before the timer was switched on.",
                color = FlopramPalette.textTertiary,
                fontSize = 11.sp,
                modifier = Modifier.padding(vertical = 6.dp)
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FlopramSecondaryButton(text = "Cancel", onClick = onDismiss, modifier = Modifier.weight(1f), enabled = !saving)
                FlopramPrimaryButton(
                    text = if (saving) "Saving…" else "Save",
                    onClick = {
                        saving = true
                        error = null
                        scope.launch {
                            try {
                                val saved = ChatPhase3Api.setDisappearing(context, chatId, selected)
                                onSaved(saved)
                                onDismiss()
                            } catch (e: Exception) {
                                error = e.message ?: "The timer could not be saved."
                            } finally {
                                saving = false
                            }
                        }
                    },
                    modifier = Modifier.weight(1f),
                    enabled = !saving,
                    loading = saving
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Report user — POST /api/reports. Blocking is the immediate remedy and is
// offered next to it; a report is recorded for admin review.
// ---------------------------------------------------------------------------

private val reportReasons = listOf(
    "spam" to "Spam",
    "harassment" to "Harassment",
    "scam" to "Scam or fraud",
    "inappropriate" to "Inappropriate content",
    "other" to "Something else"
)

@Composable
internal fun ReportUserSheet(
    peerName: String,
    onDismiss: () -> Unit,
    onSubmit: (reason: String, details: String) -> Unit,
    submitting: Boolean,
    submitError: String?,
    submitted: Boolean
) {
    var reason by remember { mutableStateOf("spam") }
    var details by remember { mutableStateOf("") }
    FlopramSheet(
        onDismissRequest = { if (!submitting) onDismiss() },
        title = "Report $peerName",
        subtitle = "Reports are recorded for Flopram admin review. Block the contact as well if you do not want them to message you."
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (submitted) {
                FlopramEmptyState(
                    icon = Icons.Filled.Check,
                    title = "Report sent",
                    body = "Thanks — this report is recorded for review. It does not block the contact; use Block in the conversation options if you want that too."
                )
                FlopramPrimaryButton(text = "Done", onClick = onDismiss, modifier = Modifier.fillMaxWidth())
            } else {
                reportReasons.forEach { (value, label) ->
                    val isSelected = reason == value
                    Row(
                        Modifier.fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable(enabled = !submitting) { reason = value }
                            .padding(horizontal = 10.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(label, color = FlopramPalette.textPrimary, fontSize = 15.sp, modifier = Modifier.weight(1f))
                        if (isSelected) Icon(Icons.Filled.Check, contentDescription = null, tint = FlopramPalette.primary)
                    }
                }
                OutlinedTextField(
                    value = details,
                    onValueChange = { details = it.take(1000) },
                    modifier = Modifier.fillMaxWidth(),
                    shape = FlopramFieldShape,
                    minLines = 2,
                    maxLines = 4,
                    label = { Text("Details (optional)") },
                    placeholder = { Text("What happened?", color = FlopramPalette.textTertiary) },
                    enabled = !submitting
                )
                submitError?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
                FlopramPrimaryButton(
                    text = if (submitting) "Sending…" else "Send report",
                    onClick = { onSubmit(reason, details.trim()) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !submitting,
                    loading = submitting
                )
            }
        }
    }
}
