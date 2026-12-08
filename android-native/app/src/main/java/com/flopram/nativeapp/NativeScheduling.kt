package com.flopram.nativeapp

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

internal data class NativeScheduledMessage(
    val id: String,
    val text: String,
    val scheduleAt: String
)

internal object ScheduledMessagesApi {
    private val client = OkHttpClient.Builder()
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
                throw IllegalStateException(json.optString("error", "The scheduled message could not be saved."))
            }
            json
        }
    }

    suspend fun schedule(
        context: Context,
        chatId: String,
        text: String,
        scheduleAt: String
    ): JSONObject = execute(
        Request.Builder()
            .url(BuildConfig.API_BASE_URL + "messages/schedule")
            .header("Authorization", "Bearer ${token(context)}")
            .header("X-Device-Type", "mobile")
            .post(
                JSONObject()
                    .put("chatId", chatId)
                    .put("text", text)
                    .put("type", "text")
                    .put("scheduleAt", scheduleAt)
                    .toString()
                    .toRequestBody("application/json".toMediaType())
            )
            .build()
    )

    suspend fun list(context: Context, chatId: String): List<NativeScheduledMessage> =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/scheduled/" + chatId)
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty().ifBlank { "[]" }
                val array = runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
                if (!response.isSuccessful) {
                    throw IllegalStateException("Scheduled messages could not be loaded.")
                }
                buildList {
                    for (i in 0 until array.length()) {
                        val item = array.optJSONObject(i) ?: continue
                        val id = item.optString("id")
                        if (id.isBlank()) continue
                        add(
                            NativeScheduledMessage(
                                id = id,
                                text = item.optString("text"),
                                scheduleAt = item.optString("scheduleAt")
                            )
                        )
                    }
                }
            }
        }

    suspend fun update(context: Context, id: String, text: String, scheduleAt: String): JSONObject =
        execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/schedule/" + id)
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .put(
                    JSONObject().put("text", text).put("scheduleAt", scheduleAt)
                        .toString().toRequestBody("application/json".toMediaType())
                )
                .build()
        )

    suspend fun delete(context: Context, id: String) {
        execute(
            Request.Builder()
                .url(BuildConfig.API_BASE_URL + "messages/schedule/" + id)
                .header("Authorization", "Bearer ${token(context)}")
                .header("X-Device-Type", "mobile")
                .delete()
                .build()
        )
    }
}

@Composable
internal fun ScheduleMessageSheet(
    chatId: String,
    onDismiss: () -> Unit,
    onScheduled: (LocalDateTime) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var scheduledAt by remember {
        mutableStateOf(LocalDateTime.now().plusHours(1).withSecond(0).withNano(0))
    }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var scheduledMessages by remember { mutableStateOf<List<NativeScheduledMessage>>(emptyList()) }
    var editingId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(chatId) { runCatching { ScheduledMessagesApi.list(context, chatId) }.onSuccess { scheduledMessages = it } }
    val dateLabel = scheduledAt.format(DateTimeFormatter.ofPattern("EEE, MMM d"))
    val timeLabel = scheduledAt.format(DateTimeFormatter.ofPattern("h:mm a"))

    FlopramSheet(
        title = if (editingId == null) "Schedule message" else "Edit scheduled message",
        subtitle = "Choose a time up to 14 days ahead. Flopram servers deliver it even when your phone is off.",
        onDismissRequest = { if (!busy) onDismiss() }
    ) {
        OutlinedTextField(
            value = text,
            onValueChange = { if (it.length <= 5000) text = it },
            modifier = Modifier.fillMaxWidth(),
            minLines = 3,
            maxLines = 6,
            placeholder = { Text("Message text…", color = FlopramPalette.textSecondary) },
            shape = RoundedCornerShape(16.dp)
        )
        Text("Choose any time up to 14 days ahead. Delivery is handled by Flopram servers, even when your phone is off.", color = FlopramPalette.textSecondary, fontSize = 11.sp)\n        Spacer(Modifier.height(4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedButton(
                enabled = !busy,
                shape = FlopramPillShape,
                onClick = {
                    val picker = DatePickerDialog(
                        context,
                        { _, year, month, day ->
                            scheduledAt = scheduledAt
                                .withYear(year)
                                .withMonth(month + 1)
                                .withDayOfMonth(day)
                        },
                        scheduledAt.year,
                        scheduledAt.monthValue - 1,
                        scheduledAt.dayOfMonth
                    )
                    val nowMillis = System.currentTimeMillis()
                    picker.datePicker.minDate = nowMillis
                    picker.datePicker.maxDate = nowMillis + 14L * 24L * 60L * 60L * 1000L
                    picker.show()
                }
            ) {
                Icon(Icons.Filled.Schedule, contentDescription = null, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(6.dp))
                Text(dateLabel, fontSize = 12.sp)
            }
            OutlinedButton(
                enabled = !busy,
                shape = FlopramPillShape,
                onClick = {
                    TimePickerDialog(
                        context,
                        { _, hour, minute ->
                            scheduledAt = scheduledAt.withHour(hour).withMinute(minute)
                        },
                        scheduledAt.hour,
                        scheduledAt.minute,
                        false
                    ).show()
                }
            ) {
                Text(timeLabel, fontSize = 12.sp)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(
                "In 1 hour" to LocalDateTime.now().plusHours(1).withSecond(0).withNano(0),
                "Tomorrow 9am" to LocalDateTime.now().plusDays(1)
                    .withHour(9).withMinute(0).withSecond(0).withNano(0),
                "Next week" to LocalDateTime.now().plusWeeks(1).withSecond(0).withNano(0),\n                "In 14 days" to LocalDateTime.now().plusDays(14).withSecond(0).withNano(0)
            ).forEach { (label, value) ->
                OutlinedButton(
                    enabled = !busy,
                    shape = FlopramPillShape,
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp),
                    onClick = { scheduledAt = value }
                ) { Text(label, fontSize = 10.sp) }
            }
        }
        if (scheduledAt <= LocalDateTime.now()) {
            Text("Choose a time in the future.", color = FlopramPalette.danger, fontSize = 12.sp)
        } else if (scheduledAt > LocalDateTime.now().plusDays(14)) {
            Text("Choose a time within the next 14 days.", color = FlopramPalette.danger, fontSize = 12.sp)
        }
        if (scheduledMessages.isNotEmpty()) {
            Text("Pending scheduled messages", color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            scheduledMessages.forEach { pending ->
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(pending.text.ifBlank { "Attachment" }, color = FlopramPalette.textPrimary, fontSize = 12.sp, maxLines = 2)
                    Text(
                        runCatching {
                            java.time.Instant.parse(pending.scheduleAt).atZone(ZoneId.systemDefault())
                                .format(DateTimeFormatter.ofPattern("EEE, MMM d · h:mm a"))
                        }.getOrDefault(pending.scheduleAt),
                        color = FlopramPalette.textSecondary,
                        fontSize = 10.sp
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            enabled = !busy,
                            onClick = {
                                editingId = pending.id
                                text = pending.text
                                scheduledAt = runCatching {
                                    java.time.Instant.parse(pending.scheduleAt).atZone(ZoneId.systemDefault()).toLocalDateTime()
                                }.getOrDefault(LocalDateTime.now().plusHours(1))
                            }
                        ) { Text("Edit", fontSize = 11.sp) }
                        OutlinedButton(
                            enabled = !busy,
                            onClick = {
                                scope.launch {
                                    busy = true
                                    try {
                                        ScheduledMessagesApi.delete(context, pending.id)
                                        scheduledMessages = ScheduledMessagesApi.list(context, chatId)
                                        if (editingId == pending.id) editingId = null
                                    } catch (e: Exception) {
                                        error = e.message ?: "Could not cancel scheduled message."
                                    } finally { busy = false }
                                }
                            }
                        ) { Text("Cancel", fontSize = 11.sp) }
                    }
                }
                androidx.compose.material3.HorizontalDivider(color = FlopramPalette.divider)
            }
        }
        error?.let { Text(it, color = FlopramPalette.danger, fontSize = 12.sp) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(
                onClick = onDismiss,
                enabled = !busy,
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape
            ) { Text("Cancel") }
            Button(
                enabled = !busy && text.trim().isNotBlank() && scheduledAt > LocalDateTime.now() && scheduledAt <= LocalDateTime.now().plusDays(14),
                onClick = {
                    if (busy) return@Button
                    busy = true
                    error = null
                    val chosen = scheduledAt
                    scope.launch {
                        try {
                            val iso = chosen.atZone(ZoneId.systemDefault()).toInstant().toString()
                            val pendingId = editingId
                            if (pendingId == null) {
                                ScheduledMessagesApi.schedule(context, chatId, text.trim(), iso)
                            } else {
                                ScheduledMessagesApi.update(context, pendingId, text.trim(), iso)
                            }
                            scheduledMessages = ScheduledMessagesApi.list(context, chatId)
                            editingId = null
                            onScheduled(chosen)
                            text = ""
                            onDismiss()
                        } catch (e: Exception) {
                            error = e.message ?: "The message could not be scheduled."
                        } finally {
                            busy = false
                        }
                    }
                },
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape
            ) {
                if (busy) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                else Text(if (editingId == null) "Schedule" else "Save changes")
            }
        }
    }
}
