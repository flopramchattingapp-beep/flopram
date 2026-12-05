package com.flopram.nativeapp

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Wallet
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Secondary "You" destinations that the web shell exposes as full panels:
 * shared files, payments, customer orders and chat folders.
 *
 * Every screen reads real server data through [onAction]; nothing here is a
 * placeholder. Loading, empty and error states are first-class because the web
 * panels show them too.
 */

// ─── Shared formatting ───

private fun hubDateLabel(value: String?): String {
    if (value.isNullOrBlank()) return ""
    return runCatching {
        val instant = Instant.parse(value)
        DateTimeFormatter.ofPattern("d MMM yyyy", Locale.US)
            .withZone(ZoneId.systemDefault())
            .format(instant)
    }.getOrElse { value.take(10) }
}

private fun hubTimeLabel(value: String?): String {
    if (value.isNullOrBlank()) return ""
    return runCatching {
        val instant = Instant.parse(value)
        DateTimeFormatter.ofPattern("HH:mm", Locale.US)
            .withZone(ZoneId.systemDefault())
            .format(instant)
    }.getOrElse { "" }
}

private fun hubMoney(cents: Long, currency: String? = null): String {
    val amount = String.format(Locale.US, "%,.2f", cents / 100.0)
    return if (currency.isNullOrBlank()) "$$amount" else "${currency.uppercase(Locale.US)} $amount"
}

private fun String.cleanPaymentNote(): String {
    val stripped = removePrefix("tip_out|").removePrefix("tip_in|")
    return stripped.ifBlank { "Payment" }
}

// ─── Files hub ───

private data class HubFile(
    val id: String,
    val chatId: String,
    val chatName: String,
    val fileUrl: String,
    val fileName: String?,
    val type: String,
    val createdAt: String?
)

@Composable
internal fun FilesHubScreen(
    chats: List<NativeChat>,
    onAction: suspend (String, JSONObject) -> JSONObject,
    onOpenChat: (NativeChat) -> Unit
) {
    var items by remember { mutableStateOf<List<HubFile>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    val chatById = remember(chats) { chats.associateBy { it.id } }

    LaunchedEffect(chats, refreshKey) {
        loading = true
        error = null
        try {
            val recent = chats.sortedByDescending { it.updatedAt }.take(8)
            val collected = mutableListOf<HubFile>()
            recent.forEach { chat ->
                val response = runCatching {
                    onAction("chat-media", JSONObject().put("chatId", chat.id))
                }.getOrNull() ?: return@forEach
                val media = response.optJSONArray("media") ?: return@forEach
                for (index in 0 until media.length()) {
                    val item = media.optJSONObject(index) ?: continue
                    val url = item.optString("fileUrl")
                    if (url.isBlank() || url == "null") continue
                    collected += HubFile(
                        id = item.optString("id"),
                        chatId = chat.id,
                        chatName = chat.title,
                        fileUrl = url,
                        fileName = item.optString("fileName").takeIf { it.isNotBlank() && it != "null" },
                        type = item.optString("type").ifBlank { "file" },
                        createdAt = item.optString("createdAt").takeIf { it.isNotBlank() }
                    )
                }
            }
            items = collected
                .sortedByDescending { it.createdAt.orEmpty() }
                .take(60)
        } catch (e: Exception) {
            error = e.message ?: "Shared files could not be loaded."
        } finally {
            loading = false
        }
    }

    when {
        loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = FlopramPalette.accent)
        }
        error != null && items.isEmpty() -> Column(
            Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.Center
        ) {
            FlopramEmptyState(
                icon = Icons.Filled.FolderOpen,
                title = "Files could not be loaded",
                body = error.orEmpty(),
                actionLabel = "Try again",
                onAction = { refreshKey++ }
            )
        }
        items.isEmpty() -> Column(
            Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.Center
        ) {
            FlopramEmptyState(
                icon = Icons.Filled.FolderOpen,
                title = "No files yet",
                body = "Photos, videos and voice notes you share will gather here."
            )
        }
        else -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Text(
                    "${items.size} recent attachments",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 4.dp, bottom = 2.dp)
                )
            }
            items(items.chunked(3), key = { row -> row.joinToString("|") { it.id } }) { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { file ->
                        HubFileCell(
                            file = file,
                            modifier = Modifier.weight(1f),
                            onClick = { chatById[file.chatId]?.let(onOpenChat) }
                        )
                    }
                    repeat(3 - row.size) {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun HubFileCell(
    file: HubFile,
    modifier: Modifier,
    onClick: () -> Unit
) {
    Box(
        modifier
            .aspectRatio(1f)
            .clip(RoundedCornerShape(14.dp))
            .background(FlopramPalette.surface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
    ) {
        if (file.type == "image") {
            AsyncImage(
                model = absoluteMediaUrl(file.fileUrl),
                contentDescription = file.fileName ?: "Shared image",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Column(
                Modifier.fillMaxSize().padding(8.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = when (file.type) {
                        "video" -> Icons.Filled.PlayCircle
                        "audio" -> Icons.Filled.GraphicEq
                        else -> Icons.Filled.Description
                    },
                    contentDescription = null,
                    tint = FlopramPalette.textTertiary,
                    modifier = Modifier.size(26.dp)
                )
                Spacer(Modifier.height(5.dp))
                Text(
                    file.fileName ?: file.type,
                    color = FlopramPalette.textSecondary,
                    fontSize = 10.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        Row(
            Modifier
                .align(Alignment.BottomStart)
                .fillMaxWidth()
                .background(Color.Black.copy(alpha = 0.58f))
                .padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Filled.Chat, contentDescription = null, tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(9.dp))
            Spacer(Modifier.width(3.dp))
            Text(
                file.chatName,
                color = Color.White.copy(alpha = 0.86f),
                fontSize = 9.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

// ─── Payments hub ───

private data class HubPayment(
    val id: String,
    val amount: Double,
    val note: String?,
    val received: Boolean,
    val createdAt: String?
)

@Composable
internal fun PaymentsHubScreen(
    accountId: String,
    onAction: suspend (String, JSONObject) -> JSONObject
) {
    var balance by remember { mutableStateOf(0.0) }
    var items by remember { mutableStateOf<List<HubPayment>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }

    LaunchedEffect(refreshKey, accountId) {
        loading = true
        error = null
        try {
            val response = onAction("payments", JSONObject())
            val balanceObject = response.optJSONObject("balance")
            balance = balanceObject?.optDouble("balance", 0.0) ?: 0.0
            val array = response.optJSONArray("items") ?: JSONArray()
            items = buildList {
                for (index in 0 until array.length()) {
                    val payment = array.optJSONObject(index) ?: continue
                    val direction = payment.optString("direction")
                    val received = when (direction) {
                        "received" -> true
                        "sent" -> false
                        else -> payment.optString("fromUserId") != accountId
                    }
                    add(
                        HubPayment(
                            id = payment.optString("id"),
                            amount = payment.optDouble("amount", 0.0),
                            note = payment.optString("note").takeIf { it.isNotBlank() && it != "null" },
                            received = received,
                            createdAt = payment.optString("createdAt").takeIf { it.isNotBlank() }
                        )
                    )
                }
            }
        } catch (e: Exception) {
            error = e.message ?: "Payments could not be loaded."
        } finally {
            loading = false
        }
    }

    if (loading) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = FlopramPalette.accent)
        }
        return
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(26.dp))
                    .background(
                        Brush.linearGradient(
                            listOf(
                                FlopramPalette.brandDeep,
                                Color(0xFF4338CA),
                                FlopramPalette.violet.copy(alpha = 0.72f)
                            )
                        )
                    )
                    .border(1.dp, Color.White.copy(alpha = 0.12f), RoundedCornerShape(26.dp))
                    .padding(20.dp)
            ) {
                Text("BALANCE", color = Color.White.copy(alpha = 0.62f), fontSize = 10.sp, letterSpacing = 1.6.sp)
                Text(
                    hubMoney((balance * 100).toLong()),
                    color = Color.White,
                    fontSize = 34.sp,
                    fontWeight = FontWeight.Bold
                )
                Text("Tips move instantly between chats.", color = Color.White.copy(alpha = 0.56f), fontSize = 12.sp)
            }
        }
        if (error != null) {
            item {
                Text(
                    error.orEmpty(),
                    color = FlopramPalette.danger,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 4.dp)
                )
            }
        }
        item {
            FlopramSectionLabel("Recent activity", Modifier.padding(start = 4.dp, top = 10.dp, bottom = 2.dp))
        }
        if (items.isEmpty()) {
            item {
                FlopramEmptyState(
                    icon = Icons.Filled.Wallet,
                    title = "No payments yet",
                    body = "Tips you send and receive appear here.",
                    actionLabel = "Refresh",
                    onAction = { refreshKey++ }
                )
            }
        } else {
            items(items, key = { it.id }) { payment ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(FlopramPalette.surface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        Modifier
                            .size(40.dp)
                            .clip(CircleShape)
                            .background(
                                if (payment.received) FlopramPalette.success.copy(alpha = 0.12f)
                                else Color.White.copy(alpha = 0.05f)
                            )
                            .border(
                                1.dp,
                                if (payment.received) FlopramPalette.success.copy(alpha = 0.22f)
                                else FlopramPalette.divider,
                                CircleShape
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            if (payment.received) Icons.Filled.ArrowDownward else Icons.Filled.ArrowUpward,
                            contentDescription = null,
                            tint = if (payment.received) FlopramPalette.success else FlopramPalette.textSecondary,
                            modifier = Modifier.size(17.dp)
                        )
                    }
                    Spacer(Modifier.width(11.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            payment.note?.cleanPaymentNote() ?: if (payment.received) "Tip received" else "Tip sent",
                            color = FlopramPalette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            listOf(hubDateLabel(payment.createdAt), hubTimeLabel(payment.createdAt))
                                .filter { it.isNotBlank() }.joinToString(" · "),
                            color = FlopramPalette.textTertiary,
                            fontSize = 11.sp
                        )
                    }
                    Text(
                        (if (payment.received) "+" else "-") + hubMoney((payment.amount * 100).toLong()),
                        color = if (payment.received) FlopramPalette.success else FlopramPalette.textPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    }
}

// ─── Orders hub ───

private fun orderStatusColor(status: String): Color = when (status) {
    "PENDING" -> FlopramPalette.warning
    "CONFIRMED" -> FlopramPalette.primary
    "PROCESSING", "READY" -> FlopramPalette.cyan
    "COMPLETED" -> FlopramPalette.success
    "CANCELLED" -> FlopramPalette.danger
    else -> FlopramPalette.textSecondary
}

private fun orderStatusLabel(status: String): String = when (status) {
    "PENDING" -> "Pending"
    "CONFIRMED" -> "Confirmed"
    "PROCESSING" -> "Processing"
    "READY" -> "Ready"
    "COMPLETED" -> "Completed"
    "CANCELLED" -> "Cancelled"
    else -> status.lowercase(Locale.US).replaceFirstChar { it.uppercase() }
}

@Composable
private fun OrderStatusPill(status: String) {
    val color = orderStatusColor(status)
    Row(
        Modifier
            .clip(FlopramPillShape)
            .background(color.copy(alpha = 0.13f))
            .border(1.dp, color.copy(alpha = 0.24f), FlopramPillShape)
            .padding(horizontal = 9.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Box(Modifier.size(6.dp).clip(CircleShape).background(color))
        Text(orderStatusLabel(status), color = color, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
internal fun OrdersHubScreen(
    onAction: suspend (String, JSONObject) -> JSONObject,
    onChatWithBusiness: (String, String, String?) -> Unit
) {
    val scope = rememberCoroutineScope()
    var orders by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var selectedId by remember { mutableStateOf<String?>(null) }
    var detail by remember { mutableStateOf<JSONObject?>(null) }
    var detailLoading by remember { mutableStateOf(false) }
    var detailError by remember { mutableStateOf<String?>(null) }
    var confirmCancel by remember { mutableStateOf(false) }
    var cancelling by remember { mutableStateOf(false) }

    LaunchedEffect(refreshKey) {
        loading = true
        error = null
        try {
            val response = onAction("orders", JSONObject())
            val array = response.optJSONArray("orders") ?: JSONArray()
            orders = buildList {
                for (index in 0 until array.length()) {
                    array.optJSONObject(index)?.let { add(it) }
                }
            }
        } catch (e: Exception) {
            error = e.message ?: "Orders could not be loaded."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(selectedId) {
        val id = selectedId ?: run {
            detail = null
            return@LaunchedEffect
        }
        detailLoading = true
        detailError = null
        try {
            detail = onAction("order-detail", JSONObject().put("id", id)).optJSONObject("order")
            if (detail == null) detailError = "This order is no longer available."
        } catch (e: Exception) {
            detailError = e.message ?: "This order could not be loaded."
        } finally {
            detailLoading = false
        }
    }

    when {
        loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = FlopramPalette.accent)
        }
        orders.isEmpty() -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center) {
            FlopramEmptyState(
                icon = Icons.Filled.ReceiptLong,
                title = if (error == null) "No orders yet" else "Orders could not be loaded",
                body = error ?: "Orders you place with businesses will appear here.",
                actionLabel = "Refresh",
                onAction = { refreshKey++ }
            )
        }
        else -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 18.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Text(
                    "Your orders",
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 4.dp)
                )
            }
            items(orders, key = { it.optString("id") }) { order ->
                val status = order.optString("status")
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(18.dp))
                        .clickable { selectedId = order.optString("id") }
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FlopramIconTile(Icons.Filled.ReceiptLong, tint = orderStatusColor(status), size = 40.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            order.optJSONObject("business")?.optString("businessName")
                                ?.takeIf { it.isNotBlank() && it != "null" }
                                ?: order.optJSONObject("business")?.optString("username")
                                    ?.takeIf { it.isNotBlank() && it != "null" }
                                ?: "Order",
                            color = FlopramPalette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        val count = order.optInt("itemCount", 0)
                        Text(
                            "${order.optString("orderNumber")} · $count ${if (count == 1) "item" else "items"}",
                            color = FlopramPalette.textTertiary,
                            fontSize = 11.sp,
                            maxLines = 1
                        )
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        OrderStatusPill(status)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            hubMoney(order.optLong("totalCents", 0), order.optString("currency").takeIf { it.isNotBlank() && it != "null" }),
                            color = FlopramPalette.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }

    if (selectedId != null) {
        FlopramSheet(
            title = detail?.optString("orderNumber")?.takeIf { it.isNotBlank() } ?: "Order",
            subtitle = "Snapshot record · live status",
            onDismissRequest = { if (!cancelling) selectedId = null }
        ) {
            when {
                detailLoading -> Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FlopramPalette.accent)
                }
                detail == null -> FlopramEmptyState(
                    icon = Icons.Filled.ReceiptLong,
                    title = "Order unavailable",
                    body = detailError ?: "This order is no longer available."
                )
                else -> {
                    val order = detail!!
                    val status = order.optString("status")
                    Column(Modifier.heightIn(max = 520.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                order.optString("orderNumber"),
                                color = FlopramPalette.textSecondary,
                                fontSize = 12.sp,
                                modifier = Modifier.weight(1f)
                            )
                            OrderStatusPill(status)
                        }
                        Spacer(Modifier.height(10.dp))
                        Text(
                            order.optJSONObject("business")?.optString("businessName")
                                ?.takeIf { it.isNotBlank() && it != "null" }
                                ?: "Business",
                            color = FlopramPalette.textPrimary,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            hubDateLabel(order.optString("createdAt")),
                            color = FlopramPalette.textTertiary,
                            fontSize = 11.sp
                        )
                        Spacer(Modifier.height(12.dp))
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(FlopramPalette.surface)
                                .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            val lines = order.optJSONArray("items") ?: JSONArray()
                            if (lines.length() == 0) {
                                Text("No line items recorded.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                            }
                            for (index in 0 until lines.length()) {
                                val line = lines.optJSONObject(index) ?: continue
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        "${line.optInt("quantity", 0)}×",
                                        color = FlopramPalette.textTertiary,
                                        fontSize = 12.sp,
                                        modifier = Modifier.width(28.dp)
                                    )
                                    Text(
                                        line.optString("name").ifBlank { "Item" },
                                        color = FlopramPalette.textPrimary,
                                        fontSize = 13.sp,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        hubMoney(line.optLong("lineTotalCents", 0), order.optString("currency").takeIf { it != "null" }),
                                        color = FlopramPalette.textSecondary,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                            HorizontalDivider(color = FlopramPalette.divider)
                            Row {
                                Text("Total", color = FlopramPalette.textSecondary, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                Text(
                                    hubMoney(order.optLong("totalCents", 0), order.optString("currency").takeIf { it != "null" }),
                                    color = FlopramPalette.textPrimary,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                        val note = order.optString("customerNote").takeIf { it.isNotBlank() && it != "null" }
                        if (note != null) {
                            Spacer(Modifier.height(10.dp))
                            Text("YOUR NOTE", color = FlopramPalette.textTertiary, fontSize = 9.sp, letterSpacing = 1.4.sp)
                            Text(note, color = FlopramPalette.textSecondary, fontSize = 12.sp)
                        }
                        Spacer(Modifier.height(14.dp))
                        val business = order.optJSONObject("business")
                        val businessId = business?.optString("userId").orEmpty()
                        if (businessId.isNotBlank() && businessId != "null") {
                            OutlinedButton(
                                onClick = {
                                    selectedId = null
                                    onChatWithBusiness(
                                        businessId,
                                        business?.optString("username")?.takeIf { it.isNotBlank() && it != "null" } ?: "business",
                                        business?.optString("avatar")?.takeIf { it.isNotBlank() && it != "null" }
                                    )
                                },
                                modifier = Modifier.fillMaxWidth(),
                                shape = FlopramPillShape
                            ) {
                                Icon(Icons.Filled.Chat, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(7.dp))
                                Text("Chat with business")
                            }
                        }
                        if (status == "PENDING") {
                            Spacer(Modifier.height(6.dp))
                            TextButton(
                                onClick = { confirmCancel = true },
                                enabled = !cancelling,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    if (cancelling) "Cancelling…" else "Cancel this order",
                                    color = FlopramPalette.danger,
                                    fontSize = 13.sp
                                )
                            }
                        }
                        if (detailError != null) {
                            Text(detailError.orEmpty(), color = FlopramPalette.danger, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }

    if (confirmCancel && detail != null) {
        FlopramDialog(
            title = "Cancel this order?",
            message = "The business will see the cancellation. This cannot be undone.",
            onDismissRequest = { if (!cancelling) confirmCancel = false },
            confirmLabel = if (cancelling) "Cancelling…" else "Cancel order",
            onConfirm = {
                if (cancelling) return@FlopramDialog
                val id = detail?.optString("id").orEmpty()
                scope.launch {
                    cancelling = true
                    detailError = null
                    try {
                        val updated = onAction("order-cancel", JSONObject().put("id", id)).optJSONObject("order")
                        if (updated != null) {
                            detail = updated
                            orders = orders.map { if (it.optString("id") == id) updated else it }
                        }
                        confirmCancel = false
                    } catch (e: Exception) {
                        detailError = e.message ?: "Could not cancel this order."
                    } finally {
                        cancelling = false
                    }
                }
            },
            confirmEnabled = !cancelling,
            destructive = true,
            dismissLabel = "Keep order"
        )
    }
}

// ─── Chat folders hub ───

private data class HubFolder(
    val id: String,
    val name: String,
    val emoji: String,
    val chatIds: List<String>
)

private fun folderIcon(id: String): ImageVector = when (id) {
    "chat" -> Icons.Filled.Chat
    "users" -> Icons.Filled.Groups
    "work" -> Icons.Filled.Work
    "book" -> Icons.Filled.Description
    "game" -> Icons.Filled.PlayCircle
    "star" -> Icons.Filled.Star
    "music" -> Icons.Filled.MusicNote
    "camera" -> Icons.Filled.CameraAlt
    "shop" -> Icons.Filled.ShoppingCart
    "edu" -> Icons.Filled.School
    "image" -> Icons.Filled.Image
    "movie" -> Icons.Filled.Movie
    else -> Icons.Filled.Folder
}

private val folderIconChoices = listOf(
    "folder", "chat", "users", "work", "book", "star", "music", "camera", "shop", "edu", "image", "movie"
)

@Composable
internal fun FoldersHubScreen(
    chats: List<NativeChat>,
    onAction: suspend (String, JSONObject) -> JSONObject,
    onOpenChat: (NativeChat) -> Unit
) {
    var folders by remember { mutableStateOf<List<HubFolder>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var expandedId by remember { mutableStateOf<String?>(null) }
    var editorTarget by remember { mutableStateOf<HubFolder?>(null) }
    var showEditor by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<HubFolder?>(null) }
    var deleting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val chatById = remember(chats) { chats.associateBy { it.id } }

    LaunchedEffect(refreshKey) {
        loading = true
        error = null
        try {
            val response = onAction("folders", JSONObject())
            val array = response.optJSONArray("folders") ?: JSONArray()
            folders = buildList {
                for (index in 0 until array.length()) {
                    val folder = array.optJSONObject(index) ?: continue
                    val members = folder.optJSONArray("chats") ?: JSONArray()
                    add(
                        HubFolder(
                            id = folder.optString("id"),
                            name = folder.optString("name").ifBlank { "Folder" },
                            emoji = folder.optString("emoji").ifBlank { "folder" },
                            chatIds = buildList {
                                for (memberIndex in 0 until members.length()) {
                                    val member = members.optJSONObject(memberIndex) ?: continue
                                    member.optString("chatId").takeIf { it.isNotBlank() }?.let { add(it) }
                                }
                            }
                        )
                    )
                }
            }
        } catch (e: Exception) {
            error = e.message ?: "Chat folders could not be loaded."
        } finally {
            loading = false
        }
    }

    when {
        loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = FlopramPalette.accent)
        }
        folders.isEmpty() -> Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center) {
            FlopramEmptyState(
                icon = Icons.Filled.FolderOpen,
                title = if (error == null) "No folders yet" else "Folders could not be loaded",
                body = error ?: "Group conversations into folders for quicker access.",
                actionLabel = "New folder",
                onAction = {
                    editorTarget = null
                    showEditor = true
                }
            )
        }
        else -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 18.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "${folders.size} ${if (folders.size == 1) "folder" else "folders"}",
                        color = FlopramPalette.textSecondary,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedButton(
                        onClick = {
                            editorTarget = null
                            showEditor = true
                        },
                        shape = FlopramPillShape,
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("New", fontSize = 12.sp)
                    }
                }
            }
            items(folders, key = { it.id }) { folder ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(FlopramPalette.surface)
                        .border(1.dp, FlopramPalette.divider, RoundedCornerShape(18.dp))
                ) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable { expandedId = if (expandedId == folder.id) null else folder.id }
                            .padding(13.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramIconTile(folderIcon(folder.emoji), tint = FlopramPalette.primary, size = 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(folder.name, color = FlopramPalette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${folder.chatIds.size} ${if (folder.chatIds.size == 1) "chat" else "chats"}",
                                color = FlopramPalette.textTertiary,
                                fontSize = 11.sp
                            )
                        }
                        IconButton(
                            onClick = {
                                editorTarget = folder
                                showEditor = true
                            }
                        ) {
                            Icon(Icons.Filled.Edit, contentDescription = "Edit folder", tint = FlopramPalette.textSecondary, modifier = Modifier.size(18.dp))
                        }
                    }
                    if (expandedId == folder.id) {
                        HorizontalDivider(color = FlopramPalette.divider)
                        if (folder.chatIds.isEmpty()) {
                            Text(
                                "No chats in this folder yet.",
                                color = FlopramPalette.textTertiary,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(13.dp)
                            )
                        } else {
                            folder.chatIds.forEach { chatId ->
                                val chat = chatById[chatId] ?: return@forEach
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .clickable { onOpenChat(chat) }
                                        .padding(horizontal = 13.dp, vertical = 9.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    FlopramAvatar(chat.avatar, chat.title, 32.dp)
                                    Spacer(Modifier.width(10.dp))
                                    Text(
                                        chat.title,
                                        color = FlopramPalette.textPrimary,
                                        fontSize = 13.sp,
                                        modifier = Modifier.weight(1f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Icon(Icons.Filled.Chat, contentDescription = null, tint = FlopramPalette.textTertiary, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showEditor) {
        FolderEditorSheet(
            existing = editorTarget,
            chats = chats,
            onDismiss = { showEditor = false },
            onSave = { name, icon, chatIds ->
                val payload = JSONObject()
                    .put("name", name)
                    .put("emoji", icon)
                    .put("chatIds", JSONArray(chatIds))
                if (editorTarget != null) {
                    payload.put("id", editorTarget!!.id)
                    onAction("folder-update", payload)
                } else {
                    onAction("folder-create", payload)
                }
                showEditor = false
                refreshKey++
            },
            onDelete = editorTarget?.let { folder ->
                {
                    showEditor = false
                    deleteTarget = folder
                }
            }
        )
    }

    deleteTarget?.let { folder ->
        FlopramDialog(
            title = "Delete “${folder.name}”?",
            message = "The folder is removed. The conversations inside it stay in Chats.",
            onDismissRequest = { if (!deleting) deleteTarget = null },
            confirmLabel = if (deleting) "Deleting…" else "Delete folder",
            onConfirm = {
                if (deleting) return@FlopramDialog
                scope.launch {
                    deleting = true
                    try {
                        onAction("folder-delete", JSONObject().put("id", folder.id))
                        deleteTarget = null
                        refreshKey++
                    } catch (e: Exception) {
                        error = e.message ?: "This folder could not be deleted."
                        deleteTarget = null
                    } finally {
                        deleting = false
                    }
                }
            },
            confirmEnabled = !deleting,
            destructive = true
        )
    }
}

@Composable
private fun FolderEditorSheet(
    existing: HubFolder?,
    chats: List<NativeChat>,
    onDismiss: () -> Unit,
    onSave: suspend (String, String, List<String>) -> Unit,
    onDelete: (() -> Unit)?
) {
    var name by remember(existing?.id) { mutableStateOf(existing?.name.orEmpty()) }
    var icon by remember(existing?.id) { mutableStateOf(existing?.emoji ?: "folder") }
    var selected by remember(existing?.id) {
        mutableStateOf(existing?.chatIds?.toSet() ?: emptySet())
    }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    FlopramSheet(
        title = if (existing == null) "New folder" else "Edit folder",
        subtitle = "Group conversations without moving them.",
        onDismissRequest = { if (!saving) onDismiss() }
    ) {
        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            placeholder = { Text("Folder name", color = FlopramPalette.textTertiary) },
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = FlopramPalette.textPrimary,
                unfocusedTextColor = FlopramPalette.textPrimary,
                focusedContainerColor = FlopramPalette.surface,
                unfocusedContainerColor = FlopramPalette.surface,
                focusedBorderColor = FlopramPalette.primary,
                unfocusedBorderColor = FlopramPalette.divider,
                cursorColor = FlopramPalette.accent
            )
        )
        Spacer(Modifier.height(10.dp))
        FlopramSectionLabel("Icon", Modifier.padding(start = 4.dp))
        Row(
            Modifier.fillMaxWidth().padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            folderIconChoices.take(6).forEach { candidate ->
                FolderIconChoice(candidate, icon == candidate) { icon = candidate }
            }
        }
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            folderIconChoices.drop(6).forEach { candidate ->
                FolderIconChoice(candidate, icon == candidate) { icon = candidate }
            }
        }
        Spacer(Modifier.height(10.dp))
        FlopramSectionLabel("Chats (${selected.size} selected)", Modifier.padding(start = 4.dp))
        LazyColumn(Modifier.fillMaxWidth().heightIn(max = 240.dp)) {
            items(chats, key = { it.id }) { chat ->
                val checked = chat.id in selected
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (checked) FlopramPalette.primary.copy(alpha = 0.12f) else Color.Transparent)
                        .clickable {
                            selected = if (checked) selected - chat.id else selected + chat.id
                        }
                        .padding(horizontal = 8.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FlopramAvatar(chat.avatar, chat.title, 30.dp)
                    Spacer(Modifier.width(10.dp))
                    Text(
                        chat.title,
                        color = FlopramPalette.textPrimary,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (checked) {
                        Icon(Icons.Filled.Star, contentDescription = null, tint = FlopramPalette.primary, modifier = Modifier.size(16.dp))
                    }
                }
            }
        }
        error?.let {
            Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
        }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth().imePadding(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (onDelete != null) {
                TextButton(onClick = { if (!saving) onDelete() }, modifier = Modifier.weight(1f)) {
                    Text("Delete", color = FlopramPalette.danger)
                }
            }
            OutlinedButton(
                onClick = onDismiss,
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape,
                enabled = !saving
            ) { Text("Cancel") }
            Button(
                onClick = {
                    if (name.trim().isBlank() || saving) return@Button
                    saving = true
                    error = null
                    scope.launch {
                        try {
                            onSave(name.trim(), icon, selected.toList())
                        } catch (e: Exception) {
                            error = e.message ?: "This folder could not be saved."
                            saving = false
                        }
                    }
                },
                modifier = Modifier.weight(1f),
                shape = FlopramPillShape,
                enabled = name.trim().isNotBlank() && !saving
            ) {
                if (saving) CircularProgressIndicator(Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                else Text(if (existing == null) "Create" else "Update")
            }
        }
    }
}

@Composable
private fun FolderIconChoice(id: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(42.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) FlopramPalette.primary.copy(alpha = 0.2f) else FlopramPalette.surface)
            .border(
                1.dp,
                if (selected) FlopramPalette.primary.copy(alpha = 0.7f) else FlopramPalette.divider,
                RoundedCornerShape(12.dp)
            )
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(folderIcon(id), contentDescription = null, tint = if (selected) FlopramPalette.primary else FlopramPalette.textSecondary, modifier = Modifier.size(19.dp))
    }
}
