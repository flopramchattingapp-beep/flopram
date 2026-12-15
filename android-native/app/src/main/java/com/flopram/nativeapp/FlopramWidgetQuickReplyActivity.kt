package com.flopram.nativeapp

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/**
 * Compact reply surface launched from a personal chat widget. It does not
 * navigate into or instantiate the main chat screen.
 */
class FlopramWidgetQuickReplyActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty()
        val chatName = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_TITLE).orEmpty().ifBlank { "Flopram chat" }
        if (chatId.isBlank()) {
            finish()
            return
        }
        window.setLayout(
            android.view.WindowManager.LayoutParams.MATCH_PARENT,
            android.view.WindowManager.LayoutParams.WRAP_CONTENT
        )
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND)
        window.attributes = window.attributes.apply { dimAmount = 0.55f }

        setContent {
            MaterialTheme {
                QuickReplyCard(
                    chatName = chatName,
                    onDismiss = { finish() },
                    onSend = { message ->
                        sendWidgetMessage(chatId, chatName, message)
                    },
                    onSent = { finish() }
                )
            }
        }
    }

    private suspend fun sendWidgetMessage(chatId: String, chatName: String, message: String) = withContext(Dispatchers.IO) {
        val token = secureSessionPreferences(this@FlopramWidgetQuickReplyActivity)
            .getString("access_token", null)
            ?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("Please sign in to send a message.")
        val body = JSONObject()
            .put("text", message)
            .put("type", "text")
            .toString()
            .toRequestBody("application/json".toMediaType())
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(chatId))
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "android-widget")
            .post(body)
            .build()
        createFlopramHttpClient(15, 20).newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val error = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(error?.takeIf { it.isNotBlank() } ?: "Message could not be sent.")
            }
        }
        FlopramPersonalChatWidget.recordMessage(
            applicationContext,
            JSONObject()
                .put("chatId", chatId)
                .put("chatName", chatName)
                .put("message", JSONObject()
                    .put("text", message)
                    .put("type", "text")
                    .put("sender", JSONObject().put("username", "You")))
        )
    }
}

@Composable
private fun QuickReplyCard(
    chatName: String,
    onDismiss: () -> Unit,
    onSend: suspend (String) -> Unit,
    onSent: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Surface(
        modifier = Modifier.fillMaxWidth().padding(16.dp),
        shape = RoundedCornerShape(24.dp),
        color = Color(0xFF0B1120),
        shadowElevation = 18.dp,
        border = androidx.compose.foundation.BorderStroke(1.dp, Color(0x334A90FF))
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Quick reply", color = Color(0xFF8BB9FF), style = MaterialTheme.typography.labelMedium)
                    Text(chatName, color = Color.White, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                }
                androidx.compose.material3.TextButton(onClick = onDismiss) {
                    Text("Close", color = Color(0xFFB8C5D8))
                }
            }
            OutlinedTextField(
                value = text,
                onValueChange = { text = it; error = null },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("Write a message…") },
                enabled = !sending,
                minLines = 2,
                maxLines = 4,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                shape = RoundedCornerShape(16.dp)
            )
            error?.let { Text(it, color = Color(0xFFFF8B9B), style = MaterialTheme.typography.bodySmall) }
            Button(
                onClick = {
                    val message = text.trim()
                    if (message.isBlank() || sending) return@Button
                    sending = true
                    error = null
                    scope.launch {
                        try {
                            onSend(message)
                            text = ""
                            onSent()
                        } catch (failure: Exception) {
                            error = failure.message ?: "Message could not be sent."
                            sending = false
                        }
                    }
                },
                enabled = text.isNotBlank() && !sending,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF3478F6))
            ) {
                Text(if (sending) "Sending…" else "Send message", color = Color.White)
            }
        }
    }
}
