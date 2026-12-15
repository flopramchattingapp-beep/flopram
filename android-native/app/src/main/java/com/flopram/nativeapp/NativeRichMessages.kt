package com.flopram.nativeapp

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal object RichMessagesApi {
    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(45, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    private fun token(context: Context): String = secureSessionPreferences(context)
        .getString("access_token", null)
        ?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Please sign in again.")

    private suspend fun execute(request: Request): JSONObject = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty().ifBlank { "{}" }
            val json = runCatching { JSONObject(raw) }.getOrElse { JSONObject() }
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "The message could not be sent."))
            }
            json
        }
    }

    suspend fun sendText(
        context: Context,
        chatId: String,
        text: String,
        replyToId: String? = null,
        viewOnce: Boolean = false
    ): JSONObject {
        val payload = JSONObject()
            .put("text", text)
            .put("type", "text")
        if (replyToId != null) payload.put("replyToId", replyToId)
        if (viewOnce) payload.put("viewOnce", true)
        return execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(chatId))
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    suspend fun sendLocation(
        context: Context,
        chatId: String,
        latitude: Double,
        longitude: Double,
        label: String
    ): JSONObject {
        val data = JSONObject()
            .put("lat", latitude)
            .put("lng", longitude)
            .put("label", label)
        val payload = JSONObject()
            .put("text", "")
            .put("type", "location")
            .put("locationData", data.toString())
        return execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(chatId))
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    suspend fun sendContact(
        context: Context,
        chatId: String,
        name: String,
        phone: String
    ): JSONObject {
        val data = JSONObject().put("name", name).put("phone", phone)
        val payload = JSONObject()
            .put("text", "")
            .put("type", "contact")
            .put("contactData", data.toString())
        return execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(chatId))
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    suspend fun sendPayment(
        context: Context,
        chatId: String,
        toUserId: String,
        amount: Double,
        note: String
    ): JSONObject {
        val payload = JSONObject()
            .put("toUserId", toUserId)
            .put("amount", amount)
            .put("chatId", chatId)
        if (note.isNotBlank()) payload.put("note", note)
        return execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "payments")
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
        )
    }

    suspend fun markViewOnce(context: Context, messageId: String): JSONObject = execute(
        Request.Builder()
            .url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(messageId) + "/view-once")
            .header("Authorization", "Bearer ${token(context)}")
            .header("X-Device-Type", "mobile")
            .put(JSONObject().toString().toRequestBody("application/json".toMediaType()))
            .build()
    )
}

@Composable
internal fun ViewOnceContent(
    message: NativeMessage,
    mine: Boolean,
    onRevealed: () -> Unit = {},
    content: @Composable () -> Unit
) {
    if (!message.viewOnce) {
        content()
        return
    }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var revealed by remember(message.id) { mutableStateOf(false) }
    var busy by remember(message.id) { mutableStateOf(false) }
    var error by remember(message.id) { mutableStateOf<String?>(null) }

    if (mine) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Lock, contentDescription = null, tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(11.dp))
                Spacer(Modifier.width(4.dp))
                Text("View-once", color = Color.White.copy(alpha = 0.7f), fontSize = 10.sp, fontWeight = FontWeight.Medium)
            }
            content()
        }
        return
    }
    if (message.viewedAt != null && !revealed) {
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                .background(Color(0x33101827)).padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Filled.Lock, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("View-once message opened", color = FlopramPalette.textSecondary, fontSize = 13.sp)
        }
        return
    }
    if (!revealed) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            OutlinedButton(
                enabled = !busy,
                onClick = {
                    if (busy) return@OutlinedButton
                    busy = true
                    error = null
                    scope.launch {
                        try {
                            RichMessagesApi.markViewOnce(context, message.id)
                            revealed = true
                            onRevealed()
                        } catch (e: Exception) {
                            error = e.message ?: "This view-once message could not be opened."
                        } finally {
                            busy = false
                        }
                    }
                },
                shape = RoundedCornerShape(12.dp)
            ) {
                if (busy) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
                else Icon(Icons.Filled.Lock, contentDescription = null, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(6.dp))
                Text("Tap to view once", fontSize = 12.sp)
            }
            error?.let { Text(it, color = FlopramPalette.danger, fontSize = 11.sp) }
        }
        return
    }
    content()
}

@Composable
internal fun PaymentMessageCard(message: NativeMessage, mine: Boolean) {
    val amount = message.paymentAmount ?: return
    val currency = when (message.paymentCurrency?.uppercase()) {
        "EUR" -> "€"
        "GBP" -> "£"
        else -> "$"
    }
    val note = message.paymentNote
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .background(if (mine) Color(0x33FFFFFF) else Color(0xFF17223B))
            .border(1.dp, Color(0x33FFD166), RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(Color(0x33FFD166)),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Filled.AccountBalanceWallet, contentDescription = null, tint = Color(0xFFFFD166), modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(
                if (mine) "Payment sent" else "Payment received",
                color = Color.White.copy(alpha = 0.72f),
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                currency + String.format("%.2f", amount),
                color = Color.White,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold
            )
            if (!note.isNullOrBlank()) {
                Text(note, color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp, maxLines = 2)
            }
        }
    }
}

@Composable
internal fun LocationMessageCard(message: NativeMessage, mine: Boolean) {
    val lat = message.locationLat ?: return
    val lng = message.locationLng ?: return
    val context = LocalContext.current
    val label = message.locationLabel?.ifBlank { "Shared location" } ?: "Shared location"
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .background(if (mine) Color(0x33FFFFFF) else Color(0xFF17223B))
            .clickable {
                val uri = Uri.parse("geo:$lat,$lng?q=$lat,$lng(" + Uri.encode(label) + ")")
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(Color(0x3322D3EE)),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Filled.LocationOn, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(label, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                String.format("%.5f, %.5f · Open in Maps", lat, lng),
                color = Color.White.copy(alpha = 0.65f),
                fontSize = 10.sp
            )
        }
    }
}

@Composable
internal fun ContactMessageCard(message: NativeMessage, mine: Boolean) {
    val name = message.contactName ?: return
    val phone = message.contactPhone.orEmpty()
    val context = LocalContext.current
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .background(if (mine) Color(0x33FFFFFF) else Color(0xFF17223B))
            .clickable(enabled = phone.isNotBlank()) {
                if (phone.isNotBlank()) {
                    runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(phone)))) }
                }
            }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(Color(0x338B5CF6)),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Filled.Person, contentDescription = null, tint = FlopramPalette.violet, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(name, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                phone.ifBlank { "Contact card" },
                color = Color.White.copy(alpha = 0.65f),
                fontSize = 11.sp
            )
        }
        if (phone.isNotBlank()) {
            Icon(Icons.Filled.Call, contentDescription = "Call contact", tint = FlopramPalette.accent, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
internal fun PaymentComposerSheet(
    chat: NativeChat,
    accountId: String,
    onDismiss: () -> Unit,
    onSent: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val recipientId = chat.peerId ?: chat.memberIds.firstOrNull { it != accountId }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val parsed = amount.replace(',', '.').toDoubleOrNull()

    FlopramSheet(
        title = "Send payment",
        subtitle = "The payment is recorded in Flopram and posted to this conversation.",
        onDismissRequest = { if (!busy) onDismiss() }
    ) {
        if (recipientId == null) {
            Text("This conversation has no recipient to pay.", color = FlopramPalette.danger, fontSize = 13.sp)
        } else {
            OutlinedTextField(
                value = amount,
                onValueChange = { value ->
                    if (value.length <= 12 && value.all { it.isDigit() || it == '.' || it == ',' }) amount = value
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Amount (USD)") },
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = KeyboardType.Decimal)
            )
            OutlinedTextField(
                value = note,
                onValueChange = { if (it.length <= 120) note = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Note (optional)") }
            )
            Text(
                "Your balance and the recipient's are checked by the Flopram server.",
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp
            )
            error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDismiss, enabled = !busy, modifier = Modifier.weight(1f), shape = FlopramPillShape) {
                    Text("Cancel")
                }
                Button(
                    enabled = !busy && parsed != null && parsed > 0,
                    onClick = {
                        if (busy || parsed == null || parsed <= 0) return@Button
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                RichMessagesApi.sendPayment(context, chat.id, recipientId, parsed, note.trim())
                                onSent()
                                onDismiss()
                            } catch (e: Exception) {
                                error = e.message ?: "The payment could not be sent."
                            } finally {
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.weight(1f),
                    shape = FlopramPillShape
                ) {
                    if (busy) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                    else Text("Send payment")
                }
            }
        }
    }
}

@Composable
internal fun ContactShareSheet(
    contacts: List<NativeContact>,
    onDismiss: () -> Unit,
    onShare: (NativeContact) -> Unit
) {
    var query by remember { mutableStateOf("") }
    val visible = remember(contacts, query) {
        val q = query.trim()
        if (q.isBlank()) contacts else contacts.filter { it.username.contains(q, true) }
    }
    FlopramSheet(
        title = "Share a contact",
        subtitle = "Send a Flopram contact card to this conversation.",
        onDismissRequest = onDismiss
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(18.dp),
            placeholder = { Text("Search your Flopram contacts", color = FlopramPalette.textSecondary) },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) }
        )
        Column(Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState())) {
            visible.forEach { contact ->
                Row(
                    Modifier.fillMaxWidth().clickable { onShare(contact) }
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FlopramAvatar(contact.avatar, contact.username, 38.dp)
                    Spacer(Modifier.width(10.dp))
                    Text(contact.username, color = FlopramPalette.textPrimary, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    TextButton(onClick = { onShare(contact) }) { Text("Share") }
                }
            }
            if (visible.isEmpty()) {
                Text(
                    if (contacts.isEmpty()) "No Flopram contacts are available yet." else "No contacts match that search.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }
    }
}
