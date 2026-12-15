package com.flopram.nativeapp

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Forward
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Reply
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.Wallpaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

private val reactionEmoji = listOf("👍", "❤️", "😂", "😮", "😢", "🙏")

@Composable
internal fun MessageActionsDialog(
    message: NativeMessage,
    accountId: String,
    isPinned: Boolean,
    onDismiss: () -> Unit,
    onReact: (String) -> Unit,
    onReply: () -> Unit,
    onEdit: () -> Unit,
    onForward: () -> Unit,
    onStar: () -> Unit,
    onPin: () -> Unit,
    onDeleteForMe: () -> Unit,
    onDeleteForEveryone: () -> Unit,
    // 4.4.6 Phase 3 — message info (sent time, delivered/read state).
    onInfo: () -> Unit = {}
) {
    val clipboard = LocalClipboardManager.current
    val mine = message.senderId != null && message.senderId == accountId
    val canEdit = mine && message.type.equals("text", true) && message.text.isNotBlank()
    FlopramSheet(onDismissRequest = onDismiss) {
        Text(
            "Message",
            color = FlopramPalette.textPrimary,
            fontSize = 17.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 4.dp, bottom = 2.dp)
        )
        Text(
            "Sent by ${message.sender}${if (message.edited) " · edited" else ""}",
            color = FlopramPalette.textSecondary,
            fontSize = 11.sp,
            modifier = Modifier.padding(start = 4.dp, bottom = 10.dp)
        )
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            reactionEmoji.forEach { emoji ->
                Box(
                    Modifier.size(42.dp)
                        .clip(CircleShape)
                        .background(FlopramPalette.surface)
                        .clickable { onReact(emoji) },
                    contentAlignment = Alignment.Center
                ) {
                    Text(emoji, fontSize = 20.sp)
                }
            }
        }
        HorizontalDivider(color = FlopramPalette.divider, modifier = Modifier.padding(vertical = 6.dp))
        if (message.text.isNotBlank() && !message.type.equals("audio", true)) {
            FlopramActionRow("Copy text", Icons.Filled.ContentCopy, onClick = {
                clipboard.setText(AnnotatedString(message.text))
                onDismiss()
            })
        }
        FlopramActionRow("Reply", Icons.Filled.Reply, onClick = {
            onDismiss()
            onReply()
        })
        FlopramActionRow("Message info", Icons.Filled.Info, onClick = {
            onDismiss()
            onInfo()
        })
        FlopramActionRow("Forward", Icons.Filled.Forward, onClick = {
            onDismiss()
            onForward()
        })
        FlopramActionRow(
            label = if (message.isStarred) "Remove from starred" else "Star message",
            icon = if (message.isStarred) Icons.Filled.Star else Icons.Filled.StarBorder,
            onClick = {
                onDismiss()
                onStar()
            }
        )
        FlopramActionRow(
            label = if (isPinned) "Unpin message" else "Pin message",
            icon = Icons.Filled.PushPin,
            onClick = {
                onDismiss()
                onPin()
            }
        )
        if (canEdit) {
            FlopramActionRow("Edit message", Icons.Filled.Edit, onClick = {
                onDismiss()
                onEdit()
            })
        }
        FlopramActionRow("Delete for me", Icons.Filled.DeleteOutline, onClick = {
            onDismiss()
            onDeleteForMe()
        })
        if (mine) {
            FlopramActionRow("Delete for everyone", Icons.Filled.Delete, destructive = true, onClick = {
                onDismiss()
                onDeleteForEveryone()
            })
        }
        Spacer(Modifier.size(8.dp))
    }
}

@Composable
internal fun MessageReactionsRow(
    message: NativeMessage,
    accountId: String,
    onReact: (String) -> Unit
) {
    if (message.reactions.isEmpty()) return
    val counts = message.reactions.values.groupingBy { it }.eachCount()
    val mine = message.reactions[accountId]
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        counts.forEach { (emoji, count) ->
            val selected = mine == emoji
            Row(
                Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(10.dp))
                    .background(if (selected) FlopramPalette.primary.copy(alpha = 0.28f) else FlopramPalette.surface)
                    .clickable { onReact(emoji) }
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(emoji, fontSize = 11.sp)
                if (count > 1) {
                    Spacer(Modifier.width(2.dp))
                    Text(count.toString(), color = FlopramPalette.textSecondary, fontSize = 10.sp)
                }
            }
        }
    }
}

internal object MessageActionsApi {
    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()

    private fun token(context: Context): String = secureSessionPreferences(context)
        .getString("access_token", null)
        ?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Please sign in again.")

    suspend fun react(context: Context, messageId: String, emoji: String): JSONObject =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/$messageId/react")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .put(JSONObject().put("emoji", emoji).toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun delete(context: Context, messageId: String, forEveryone: Boolean): JSONObject =
        withContext(Dispatchers.IO) {
            val mode = if (forEveryone) "everyone" else "me"
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/$messageId?mode=$mode")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .delete()
                .build()
            execute(request)
        }

    suspend fun edit(context: Context, messageId: String, text: String): JSONObject =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/$messageId/edit")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .put(JSONObject().put("text", text).toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun forward(context: Context, messageId: String, chatIds: List<String>): JSONObject =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().put("targetChatIds", org.json.JSONArray(chatIds))
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/forward/$messageId")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun star(context: Context, messageId: String): Boolean =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/$messageId/star")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .put(JSONObject().toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request).optBoolean("starred", false)
        }

    suspend fun pin(context: Context, chatId: String, messageId: String?): JSONObject =
        withContext(Dispatchers.IO) {
            val target = messageId ?: "null"
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/pin/$chatId/$target")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .put(JSONObject().toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun upload(
        context: Context,
        chatId: String,
        uri: Uri,
        text: String,
        replyToId: String?
    ): JSONObject = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val mime = resolver.getType(uri) ?: "application/octet-stream"
        val type = when {
            mime.startsWith("image/") -> "image"
            mime.startsWith("video/") -> "video"
            mime.startsWith("audio/") -> "audio"
            else -> "file"
        }
        val fileName = queryDisplayName(context, uri)
        val temp = File.createTempFile("flopram-upload-", ".tmp", context.cacheDir)
        try {
            resolver.openInputStream(uri)?.use { input ->
                temp.outputStream().use { output -> input.copyTo(output) }
            } ?: throw IllegalStateException("Could not read the selected file.")
            val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("type", type)
            if (text.isNotBlank()) builder.addFormDataPart("text", text)
            if (replyToId != null) builder.addFormDataPart("replyToId", replyToId)
            builder.addFormDataPart("file", fileName, temp.asRequestBody(mime.toMediaType()))
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/$chatId")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(builder.build())
                .build()
            execute(request)
        } finally {
            temp.delete()
        }
    }

    suspend fun analyze(context: Context, message: String, conversationContext: String? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().put("message", message)
            if (!conversationContext.isNullOrBlank()) payload.put("context", conversationContext)
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "ai/analyze")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun translate(context: Context, message: String, targetLanguage: String): JSONObject =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().put("message", message).put("targetLanguage", targetLanguage)
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "ai/translate")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            execute(request)
        }

    suspend fun suggest(context: Context, messages: List<Pair<String, String>>): List<String> =
        withContext(Dispatchers.IO) {
            val payload = JSONObject().put("messages", org.json.JSONArray().apply {
                messages.forEach { (senderName, text) ->
                    put(JSONObject().put("senderName", senderName).put("text", text))
                }
            })
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "ai/suggest")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            val response = execute(request)
            val array = response.optJSONArray("suggestions") ?: org.json.JSONArray()
            buildList {
                for (i in 0 until array.length()) {
                    val value = array.optString(i).trim()
                    if (value.isNotEmpty()) add(value)
                }
            }
        }

    private fun queryDisplayName(context: Context, uri: Uri): String {
        runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val name = cursor.getString(0)
                        if (!name.isNullOrBlank()) return name
                    }
                }
        }
        return uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() } ?: "attachment"
    }

    private fun execute(request: Request): JSONObject {
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = runCatching { JSONObject(raw.ifBlank { "{}" }) }.getOrElse { JSONObject() }
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "The message action failed."))
            }
            return json
        }
    }
}
