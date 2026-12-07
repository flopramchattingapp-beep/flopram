package com.flopram.nativeapp

import android.content.Context
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Image
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal data class NativePollVote(
    val userId: String,
    val username: String,
    val optionIndex: Int
)

internal data class NativePoll(
    val id: String,
    val question: String,
    val options: List<String>,
    val votes: List<NativePollVote>,
    val createdAt: String
)

internal object ChatExtrasApi {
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

    suspend fun getChatJson(context: Context, chatId: String): JSONObject {
        val raw = execute(requestBuilder(context, "chats/" + Uri.encode(chatId)).get().build())
        return JSONObject(raw)
    }

    suspend fun getArrayJson(context: Context, path: String): JSONArray {
        val raw = execute(requestBuilder(context, path).get().build())
        return runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
    }

    suspend fun postJson(context: Context, path: String, payload: JSONObject): JSONObject {
        val raw = execute(
            requestBuilder(context, path)
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
        return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
    }

    suspend fun putJson(context: Context, path: String, payload: JSONObject): JSONObject {
        val raw = execute(
            requestBuilder(context, path)
                .put(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
        return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
    }

    suspend fun deleteJson(context: Context, path: String): JSONObject {
        val raw = execute(requestBuilder(context, path).delete().build())
        return runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
    }

    private fun parsePoll(item: JSONObject): NativePoll {
        val votes = buildList {
            val array = item.optJSONArray("votes") ?: JSONArray()
            for (index in 0 until array.length()) {
                val vote = array.optJSONObject(index) ?: continue
                add(
                    NativePollVote(
                        userId = vote.optString("userId"),
                        username = vote.optJSONObject("user")?.optString("username").orEmpty(),
                        optionIndex = vote.optInt("optionIndex", -1)
                    )
                )
            }
        }
        return NativePoll(
            id = item.optString("id"),
            question = item.optString("question"),
            options = parseNativeStringList(item.opt("options")),
            votes = votes,
            createdAt = item.optString("createdAt")
        )
    }

    suspend fun getPolls(context: Context, chatId: String): List<NativePoll> {
        val raw = execute(requestBuilder(context, "messages/polls/" + Uri.encode(chatId)).get().build())
        val array = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
        return buildList {
            for (index in 0 until array.length()) {
                array.optJSONObject(index)?.let { add(parsePoll(it)) }
            }
        }
    }

    suspend fun createPoll(context: Context, chatId: String, question: String, options: List<String>): NativePoll {
        val payload = JSONObject()
            .put("question", question)
            .put("options", JSONArray(options))
        val raw = execute(
            requestBuilder(context, "messages/poll/" + Uri.encode(chatId))
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
        return parsePoll(JSONObject(raw))
    }

    suspend fun vote(context: Context, pollId: String, optionIndex: Int): NativePoll {
        val payload = JSONObject().put("optionIndex", optionIndex)
        val raw = execute(
            requestBuilder(context, "messages/poll/vote/" + Uri.encode(pollId))
                .put(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
        return parsePoll(JSONObject(raw))
    }

    suspend fun setWallpaper(context: Context, chatId: String, wallpaper: String?): Unit {
        val payload = JSONObject().put("wallpaper", wallpaper ?: JSONObject.NULL)
        execute(
            requestBuilder(context, "chats/" + Uri.encode(chatId) + "/wallpaper")
                .put(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    suspend fun searchMessages(context: Context, chatId: String, query: String): List<NativeMessage> {
        val raw = execute(
            requestBuilder(context, "messages/" + Uri.encode(chatId) + "?q=" + Uri.encode(query)).get().build()
        )
        val array = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
        return parseMessages(array)
    }
}

private val wallpaperPresets = listOf(
    "none" to "Default",
    "flopram:abyss" to "Abyss",
    "flopram:aurora" to "Aurora",
    "flopram:nebula" to "Nebula",
    "flopram:grid" to "Grid",
    "flopram:tide" to "Tide"
)

internal fun wallpaperName(value: String?): String = when {
    value.isNullOrBlank() || value == "none" -> "Default"
    value == "flopram:abyss" -> "Abyss"
    value == "flopram:aurora" -> "Aurora"
    value == "flopram:nebula" -> "Nebula"
    value == "flopram:grid" -> "Grid"
    value == "flopram:tide" -> "Tide"
    else -> "Custom image"
}

@Composable
internal fun WallpaperBackdrop(wallpaper: String?) {
    val value = wallpaper?.takeIf { it.isNotBlank() && it != "none" && it != "null" } ?: return
    when {
        value == "flopram:grid" -> Canvas(Modifier.fillMaxSize()) {
            val step = 22.dp.toPx()
            val dot = 1.dp.toPx()
            val color = Color(0x247DB4FF)
            var x = 0f
            while (x <= size.width) {
                var y = 0f
                while (y <= size.height) {
                    drawCircle(color, dot, Offset(x, y))
                    y += step
                }
                x += step
            }
        }
        value.startsWith("flopram:") -> Box(
            Modifier.fillMaxSize().background(
                when (value) {
                    "flopram:abyss" -> Brush.verticalGradient(
                        listOf(Color(0xFF0A1633), Color(0xFF050A16), Color(0xFF020409))
                    )
                    "flopram:aurora" -> Brush.linearGradient(
                        listOf(Color(0xFF06222B), Color(0xFF071736), Color(0xFF020409))
                    )
                    "flopram:nebula" -> Brush.verticalGradient(
                        listOf(Color(0xFF160D2E), Color(0xFF091127), Color(0xFF020409))
                    )
                    "flopram:tide" -> Brush.verticalGradient(
                        listOf(Color(0xFF04202B), Color(0xFF031420), Color(0xFF020409))
                    )
                    else -> Brush.verticalGradient(listOf(Color(0xFF070C18), Color(0xFF020409)))
                }
            )
        )
        else -> AsyncImage(
            model = absoluteMediaUrl(value),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            alpha = 0.22f,
            modifier = Modifier.fillMaxSize()
        )
    }
}

@Composable
internal fun ChatWallpaperSheet(
    chatId: String,
    current: String?,
    onDismiss: () -> Unit,
    onSaved: (String?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selected by remember(current) {
        mutableStateOf(
            when {
                current.isNullOrBlank() || current == "none" -> "none"
                current.startsWith("flopram:") -> current
                else -> "custom"
            }
        )
    }
    var customUrl by remember(current) {
        mutableStateOf(current?.takeIf { it.isNotBlank() && !it.startsWith("flopram:") && it != "none" }.orEmpty())
    }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    FlopramSheet(
        title = "Chat wallpaper",
        subtitle = "Choose a Flopram preset or paste an image URL.",
        onDismissRequest = { if (!saving) onDismiss() }
    ) {
        Column(
            Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            wallpaperPresets.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { (id, label) ->
                        val isSelected = selected == id
                        Column(
                            Modifier.weight(1f)
                                .clip(RoundedCornerShape(14.dp))
                                .background(FlopramPalette.surface)
                                .border(
                                    if (isSelected) 2.dp else 1.dp,
                                    if (isSelected) FlopramPalette.primary else FlopramPalette.divider,
                                    RoundedCornerShape(14.dp)
                                )
                                .clickable(enabled = !saving) {
                                    selected = id
                                    customUrl = ""
                                }
                                .padding(8.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Box(
                                Modifier.fillMaxWidth().height(58.dp).clip(RoundedCornerShape(10.dp))
                            ) {
                                if (id == "none") {
                                    Box(Modifier.fillMaxSize().background(FlopramPalette.elevatedSurface))
                                } else {
                                    WallpaperBackdrop(id)
                                }
                                if (isSelected) {
                                    Box(
                                        Modifier.align(Alignment.TopEnd).padding(5.dp).size(18.dp)
                                            .clip(CircleShape).background(FlopramPalette.primary),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(12.dp))
                                    }
                                }
                            }
                            Text(label, color = FlopramPalette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            OutlinedTextField(
                value = customUrl,
                onValueChange = { value ->
                    if (value.length <= 500) {
                        customUrl = value
                        if (value.isNotBlank()) selected = "custom"
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                label = { Text("Custom image URL") },
                placeholder = { Text("https://…", color = FlopramPalette.textTertiary) },
                leadingIcon = { Icon(Icons.Filled.Image, contentDescription = null, tint = FlopramPalette.textSecondary) }
            )
            error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDismiss, enabled = !saving, modifier = Modifier.weight(1f), shape = FlopramPillShape) {
                    Text("Cancel")
                }
                Button(
                    enabled = !saving && (selected != "custom" || customUrl.startsWith("http")),
                    onClick = {
                        val value = when {
                            selected == "custom" -> customUrl.trim()
                            selected == "none" -> null
                            else -> selected
                        }
                        saving = true
                        error = null
                        scope.launch {
                            try {
                                ChatExtrasApi.setWallpaper(context, chatId, value)
                                onSaved(value)
                                onDismiss()
                            } catch (e: Exception) {
                                error = e.message ?: "The wallpaper could not be saved."
                            } finally {
                                saving = false
                            }
                        }
                    },
                    modifier = Modifier.weight(1f),
                    shape = FlopramPillShape
                ) {
                    if (saving) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                    else Text("Save wallpaper")
                }
            }
        }
    }
}

@Composable
internal fun PollsSheet(
    chatId: String,
    currentUserId: String,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var polls by remember(chatId) { mutableStateOf<List<NativePoll>>(emptyList()) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var showCreate by remember(chatId) { mutableStateOf(false) }
    var question by remember(chatId) { mutableStateOf("") }
    var options by remember(chatId) { mutableStateOf(listOf("", "")) }
    var creating by remember(chatId) { mutableStateOf(false) }
    var votingKey by remember(chatId) { mutableStateOf<String?>(null) }
    var reload by remember(chatId) { mutableIntStateOf(0) }

    LaunchedEffect(chatId, reload) {
        loading = true
        error = null
        try {
            polls = ChatExtrasApi.getPolls(context, chatId)
        } catch (e: Exception) {
            error = e.message ?: "Polls could not be loaded."
        } finally {
            loading = false
        }
    }

    FlopramSheet(
        title = "Polls",
        subtitle = "Ask the conversation and see live results.",
        onDismissRequest = onDismiss
    ) {
        Column(
            Modifier.heightIn(max = 520.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (loading) {
                Box(Modifier.fillMaxWidth().padding(18.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                }
            }
            error?.let { message ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(message, color = FlopramPalette.danger, fontSize = 12.sp)
                    TextButton(onClick = { reload += 1 }) { Text("Try again") }
                }
            }
            if (!loading) {
                if (polls.isEmpty() && !showCreate) {
                    Text("No polls yet. Create the first one.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                }
                polls.forEach { poll ->
                    PollCard(
                        poll = poll,
                        currentUserId = currentUserId,
                        votingKey = votingKey,
                        onVote = { optionIndex ->
                            if (votingKey == null) {
                                votingKey = poll.id + ":" + optionIndex
                                scope.launch {
                                    try {
                                        val updated = ChatExtrasApi.vote(context, poll.id, optionIndex)
                                        polls = polls.map { if (it.id == updated.id) updated else it }
                                    } catch (e: Exception) {
                                        error = e.message ?: "Your vote could not be recorded."
                                    } finally {
                                        votingKey = null
                                    }
                                }
                            }
                        }
                    )
                }
            }
            if (!showCreate) {
                Button(onClick = { showCreate = true }, shape = FlopramPillShape) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("New poll")
                }
            } else {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                        .background(FlopramPalette.surface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text("Create a poll", color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    OutlinedTextField(
                        value = question,
                        onValueChange = { question = it.take(140) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        placeholder = { Text("Poll question", color = FlopramPalette.textTertiary) }
                    )
                    options.forEachIndexed { index, value ->
                        OutlinedTextField(
                            value = value,
                            onValueChange = { next ->
                                options = options.toMutableList().also { it[index] = next.take(60) }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            placeholder = { Text("Option ${index + 1}", color = FlopramPalette.textTertiary) }
                        )
                    }
                    if (options.size < 6) {
                        TextButton(onClick = { options = options + "" }) {
                            Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Add option", fontSize = 12.sp)
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                showCreate = false
                                question = ""
                                options = listOf("", "")
                            },
                            enabled = !creating,
                            modifier = Modifier.weight(1f),
                            shape = FlopramPillShape
                        ) { Text("Cancel") }
                        Button(
                            enabled = !creating && question.isNotBlank() && options.count { it.isNotBlank() } >= 2,
                            onClick = {
                                val valid = options.map { it.trim() }.filter { it.isNotBlank() }
                                if (question.isBlank() || valid.size < 2) return@Button
                                creating = true
                                error = null
                                scope.launch {
                                    try {
                                        val created = ChatExtrasApi.createPoll(context, chatId, question.trim(), valid)
                                        polls = listOf(created) + polls
                                        showCreate = false
                                        question = ""
                                        options = listOf("", "")
                                    } catch (e: Exception) {
                                        error = e.message ?: "The poll could not be created."
                                    } finally {
                                        creating = false
                                    }
                                }
                            },
                            modifier = Modifier.weight(1f),
                            shape = FlopramPillShape
                        ) {
                            if (creating) CircularProgressIndicator(Modifier.size(15.dp), color = Color.White, strokeWidth = 2.dp)
                            else Text("Create poll")
                        }
                    }
                }
            }
        }
        if (showCreate) {
            Text(
                "Votes are recorded by the Flopram server and shared with every member.",
                color = FlopramPalette.textTertiary,
                fontSize = 10.sp
            )
        }
    }
}

@Composable
private fun PollCard(
    poll: NativePoll,
    currentUserId: String,
    votingKey: String?,
    onVote: (Int) -> Unit
) {
    val total = poll.votes.size
    val counts = remember(poll.votes) {
        poll.votes.groupingBy { it.optionIndex }.eachCount()
    }
    val myVote = poll.votes.firstOrNull { it.userId == currentUserId }?.optionIndex
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .background(FlopramPalette.surface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.BarChart, contentDescription = null, tint = FlopramPalette.primary, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text(poll.question, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        }
        poll.options.forEachIndexed { index, option ->
            val count = counts[index] ?: 0
            val percent = if (total > 0) count * 100 / total else 0
            val mine = myVote == index
            val busy = votingKey == poll.id + ":" + index
            Box(
                Modifier.fillMaxWidth().height(38.dp).clip(RoundedCornerShape(10.dp))
                    .background(Color(0x14FFFFFF))
                    .border(
                        1.dp,
                        if (mine) FlopramPalette.primary.copy(alpha = 0.6f) else FlopramPalette.divider,
                        RoundedCornerShape(10.dp)
                    )
                    .clickable(enabled = votingKey == null) { onVote(index) }
            ) {
                Box(
                    Modifier.fillMaxWidth(percent / 100f).fillMaxHeight()
                        .background(FlopramPalette.primary.copy(alpha = 0.18f))
                )
                Row(
                    Modifier.fillMaxSize().padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (busy) {
                        CircularProgressIndicator(Modifier.size(13.dp), strokeWidth = 2.dp)
                    } else if (mine) {
                        Icon(Icons.Filled.Check, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(14.dp))
                    }
                    Spacer(Modifier.width(5.dp))
                    Text(option, color = FlopramPalette.textPrimary, fontSize = 12.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("$percent% · $count", color = FlopramPalette.textTertiary, fontSize = 11.sp)
                }
            }
        }
        Text(
            buildString {
                append(total).append(if (total == 1) " vote" else " votes")
                if (poll.createdAt.isNotBlank()) append(" · ").append(poll.createdAt.take(10))
            },
            color = FlopramPalette.textTertiary,
            fontSize = 10.sp
        )
    }
}

@Composable
internal fun FullScreenImageViewer(url: String, onDismiss: () -> Unit) {
    var scale by remember(url) { mutableStateOf(1f) }
    var offset by remember(url) { mutableStateOf(Offset.Zero) }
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
                model = url,
                contentDescription = "Shared image",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize()
                    .graphicsLayer(
                        scaleX = scale,
                        scaleY = scale,
                        translationX = offset.x,
                        translationY = offset.y
                    )
                    .transformable(transformState)
                    .pointerInput(url) {
                        detectTapGestures(
                            onDoubleTap = {
                                scale = if (scale > 1f) 1f else 2.5f
                                offset = Offset.Zero
                            }
                        )
                    }
            )
            IconButton(
                onClick = onDismiss,
                modifier = Modifier.align(Alignment.TopEnd).padding(14.dp)
                    .size(40.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.55f))
            ) {
                Icon(Icons.Filled.Close, contentDescription = "Close image", tint = Color.White)
            }
            Text(
                if (scale > 1f) "Pinch to zoom · double-tap to reset" else "Pinch to zoom · double-tap to enlarge",
                color = Color.White.copy(alpha = 0.55f),
                fontSize = 11.sp,
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 28.dp)
            )
        }
    }
}
