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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ExitToApp
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

internal data class NativeGroupMember(
    val id: String,
    val username: String,
    val avatar: String?,
    val role: String
)

internal data class NativeGroupDetails(
    val id: String,
    val name: String,
    val description: String,
    val avatar: String?,
    val members: List<NativeGroupMember>
)

internal object GroupInfoApi {
    private suspend fun get(context: Context, chatId: String): JSONObject =
        ChatExtrasApi.getChatJson(context, chatId)

    private fun parseDetails(json: JSONObject): NativeGroupDetails {
        val members = buildList {
            val array = json.optJSONArray("members") ?: JSONArray()
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val id = item.optString("id").ifBlank { item.optString("userId") }
                if (id.isBlank()) continue
                add(
                    NativeGroupMember(
                        id = id,
                        username = item.optString("username").ifBlank { "Flopram user" },
                        avatar = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                        role = item.optString("role", "member").ifBlank { "member" }
                    )
                )
            }
        }
        return NativeGroupDetails(
            id = json.optString("id"),
            name = json.optString("name").ifBlank { "Group" },
            description = json.optString("description").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
            avatar = json.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
            members = members
        )
    }

    suspend fun load(context: Context, chatId: String): NativeGroupDetails = parseDetails(get(context, chatId))

    suspend fun update(context: Context, chatId: String, name: String, description: String): NativeGroupDetails {
        val payload = JSONObject().put("name", name).put("description", description)
        val json = ChatExtrasApi.putJson(context, "chats/" + Uri.encode(chatId) + "/group", payload)
        return parseDetails(json)
    }

    suspend fun addMembers(context: Context, chatId: String, userIds: List<String>): NativeGroupDetails {
        val payload = JSONObject().put("userIds", JSONArray(userIds))
        val json = ChatExtrasApi.postJson(context, "chats/" + Uri.encode(chatId) + "/members", payload)
        return parseDetails(json)
    }

    suspend fun removeMember(context: Context, chatId: String, userId: String): NativeGroupDetails {
        val json = ChatExtrasApi.deleteJson(
            context,
            "chats/" + Uri.encode(chatId) + "/members/" + Uri.encode(userId)
        )
        return if (json.optBoolean("deleted", false)) {
            NativeGroupDetails(chatId, "Group", "", null, emptyList())
        } else parseDetails(json)
    }

    suspend fun setRole(context: Context, chatId: String, userId: String, role: String): NativeGroupDetails {
        val payload = JSONObject().put("role", role)
        val json = ChatExtrasApi.putJson(
            context,
            "chats/" + Uri.encode(chatId) + "/members/" + Uri.encode(userId) + "/role",
            payload
        )
        return parseDetails(json)
    }

    suspend fun createInviteCode(context: Context, chatId: String): String =
        ChatExtrasApi.postJson(context, "chats/" + Uri.encode(chatId) + "/invite-code", JSONObject())
            .optString("inviteCode")

    suspend fun leave(context: Context, chatId: String) {
        ChatExtrasApi.postJson(context, "chats/" + Uri.encode(chatId) + "/leave", JSONObject())
    }

    suspend fun delete(context: Context, chatId: String) {
        ChatExtrasApi.deleteJson(context, "chats/" + Uri.encode(chatId))
    }
}

@Composable
internal fun GroupInfoSheet(
    chatId: String,
    accountId: String,
    account: Account,
    contacts: List<NativeContact>,
    onDismiss: () -> Unit,
    onChanged: () -> Unit,
    onLeft: () -> Unit,
    onReplyToStatus: (String, String, String) -> Unit = { _, _, _ -> },
    onOpenUpdatesGroups: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var details by remember(chatId) { mutableStateOf<NativeGroupDetails?>(null) }
    var loading by remember(chatId) { mutableStateOf(true) }
    var error by remember(chatId) { mutableStateOf<String?>(null) }
    var status by remember(chatId) { mutableStateOf<String?>(null) }
    var busy by remember(chatId) { mutableStateOf(false) }
    var reload by remember(chatId) { mutableIntStateOf(0) }
    var name by remember(chatId) { mutableStateOf("") }
    var description by remember(chatId) { mutableStateOf("") }
    var showAddMembers by remember(chatId) { mutableStateOf(false) }
    var memberQuery by remember(chatId) { mutableStateOf("") }
    var inviteCode by remember(chatId) { mutableStateOf<String?>(null) }
    var removeTarget by remember(chatId) { mutableStateOf<NativeGroupMember?>(null) }
    var confirmLeave by remember(chatId) { mutableStateOf(false) }
    var confirmDelete by remember(chatId) { mutableStateOf(false) }
    var showGroupSettings by remember(chatId) { mutableStateOf(false) }
    var showGroupPermissions by remember(chatId) { mutableStateOf(false) }
    var profileContact by remember(chatId) { mutableStateOf<NativeContact?>(null) }

    LaunchedEffect(chatId, reload) {
        loading = true
        error = null
        try {
            val loaded = GroupInfoApi.load(context, chatId)
            details = loaded
            name = loaded.name
            description = loaded.description
        } catch (e: Exception) {
            error = e.message ?: "Group information could not be loaded."
        } finally {
            loading = false
        }
    }

    fun applyResult(result: NativeGroupDetails, message: String) {
        details = result
        name = result.name
        description = result.description
        status = message
        onChanged()
    }

    FlopramSheet(
        title = "Group information",
        subtitle = "Members, admin controls and invites",
        onDismissRequest = { if (!busy) onDismiss() }
    ) {
        Column(
            Modifier.heightIn(max = 560.dp).verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (loading && details == null) {
                Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                }
            }
            error?.let { message ->
                Text(message, color = FlopramPalette.danger, fontSize = 12.sp)
                TextButton(onClick = { reload += 1 }) { Text("Try again") }
            }
            val current = details
            if (current != null) {
                val isAdmin = current.members.any { it.id == accountId && it.role == "admin" }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(
                        Modifier.size(58.dp).clip(CircleShape).background(FlopramPalette.elevatedSurface),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(current.name.take(1).uppercase(), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                        if (!current.avatar.isNullOrBlank()) {
                            coil.compose.AsyncImage(
                                model = absoluteMediaUrl(current.avatar),
                                contentDescription = "Group picture",
                                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                modifier = Modifier.fillMaxWidth().height(58.dp).clip(CircleShape)
                            )
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        Text(current.name, color = FlopramPalette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "${current.members.size} member${if (current.members.size == 1) "" else "s"}" +
                                if (isAdmin) " · You are an admin" else "",
                            color = FlopramPalette.textSecondary,
                            fontSize = 12.sp
                        )
                    }
                }
                if (current.description.isNotBlank() && !isAdmin) {
                    Text(current.description, color = FlopramPalette.textSecondary, fontSize = 13.sp)
                }
                if (isAdmin) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it.take(80) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("Group name") },
                        shape = RoundedCornerShape(14.dp)
                    )
                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it.take(240) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text("Description") },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(14.dp)
                    )
                    Button(
                        enabled = !busy && name.isNotBlank() && (name != current.name || description != current.description),
                        onClick = {
                            if (busy) return@Button
                            busy = true
                            status = null
                            scope.launch {
                                try {
                                    val updated = GroupInfoApi.update(context, chatId, name.trim(), description.trim())
                                    applyResult(updated, "Group details saved.")
                                } catch (e: Exception) {
                                    status = e.message ?: "Group details could not be saved."
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        shape = FlopramPillShape
                    ) { Text("Save changes") }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        enabled = !busy && isAdmin,
                        onClick = {
                            if (busy) return@OutlinedButton
                            busy = true
                            status = null
                            scope.launch {
                                try {
                                    inviteCode = GroupInfoApi.createInviteCode(context, chatId)
                                    status = "Invite link created."
                                } catch (e: Exception) {
                                    status = e.message ?: "An invite code could not be created."
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        modifier = Modifier.weight(1f),
                        shape = FlopramPillShape
                    ) { Text(if (inviteCode == null) "Create invite" else "New invite") }
                    if (inviteCode != null) {
                        OutlinedButton(
                            onClick = {
                                val code = inviteCode ?: return@OutlinedButton
                                runCatching {
                                    context.startActivity(
                                        Intent.createChooser(
                                            Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_TEXT, "Join ${current.name} on Flopram: https://flopram.vercel.app/join/$code")
                                            },
                                            "Share invite"
                                        )
                                    )
                                }
                            },
                            modifier = Modifier.weight(1f),
                            shape = FlopramPillShape
                        ) {
                            Icon(Icons.Filled.Share, contentDescription = null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Share link")
                        }
                    }
                }
                inviteCode?.let { code ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(FlopramPalette.elevatedSurface)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Filled.ContentCopy, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(8.dp))
                        val inviteLink = "https://flopram.vercel.app/join/$code"
                        Text(inviteLink, color = FlopramPalette.textPrimary, fontSize = 11.sp, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        TextButton(onClick = {
                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Flopram group invite", inviteLink))
                            status = "Invite link copied."
                        }) { Text("Copy link", fontSize = 12.sp) }
                    }
                }
                GroupStatusEntryRow(
                    chatId = chatId,
                    chatTitle = current.name,
                    accountId = accountId,
                    onReplyToStatus = onReplyToStatus,
                    onOpenUpdatesGroups = onOpenUpdatesGroups,
                    onRefreshChats = onChanged
                )
                if (isAdmin) {
                    FlopramActionRow("Group settings", Icons.Filled.Settings, { showGroupSettings = true },
                        supporting = "Who can send messages and edit this group")
                    FlopramActionRow("Status posting rights", Icons.Filled.Campaign, { showGroupPermissions = true },
                        supporting = "Who else may post group updates")
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Members", color = FlopramPalette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    if (isAdmin) {
                        TextButton(onClick = { showAddMembers = !showAddMembers }) {
                            Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (showAddMembers) "Close" else "Add", fontSize = 12.sp)
                        }
                    }
                }
                if (showAddMembers) {
                    val memberIds = current.members.map { it.id }.toSet()
                    val candidates = contacts
                        .filter { it.id !in memberIds && (memberQuery.isBlank() || it.username.contains(memberQuery, true)) }
                        .take(8)
                    OutlinedTextField(
                        value = memberQuery,
                        onValueChange = { memberQuery = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        placeholder = { Text("Search contacts", color = FlopramPalette.textTertiary) },
                        leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = FlopramPalette.textSecondary) }
                    )
                    if (candidates.isEmpty()) {
                        Text("No contacts available to add.", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                    }
                    candidates.forEach { contact ->
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            FlopramAvatar(contact.avatar, contact.username, 32.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(contact.username, color = FlopramPalette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1f))
                            TextButton(
                                enabled = !busy,
                                onClick = {
                                    if (busy) return@TextButton
                                    busy = true
                                    status = null
                                    scope.launch {
                                        try {
                                            val updated = GroupInfoApi.addMembers(context, chatId, listOf(contact.id))
                                            applyResult(updated, "${contact.username} added.")
                                        } catch (e: Exception) {
                                            status = e.message ?: "The member could not be added."
                                        } finally {
                                            busy = false
                                        }
                                    }
                                }
                            ) { Text("Add", fontSize = 12.sp) }
                        }
                    }
                }
                current.members.forEach { member ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(FlopramPalette.surface)
                            .then(Modifier.clickable {
                                profileContact = contacts.firstOrNull { it.id == member.id }
                                    ?: NativeContact(id = member.id, username = member.username, avatar = member.avatar, online = false)
                            })
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FlopramAvatar(member.avatar, member.username, 34.dp)
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                if (member.id == accountId) "${member.username} (you)" else member.username,
                                color = FlopramPalette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                if (member.role == "admin") "Admin" else "Member",
                                color = if (member.role == "admin") FlopramPalette.accent else FlopramPalette.textSecondary,
                                fontSize = 10.sp
                            )
                        }
                        if (isAdmin && member.id != accountId) {
                            TextButton(
                                enabled = !busy,
                                onClick = {
                                    if (busy) return@TextButton
                                    busy = true
                                    status = null
                                    scope.launch {
                                        try {
                                            val updated = GroupInfoApi.setRole(
                                                context,
                                                chatId,
                                                member.id,
                                                if (member.role == "admin") "member" else "admin"
                                            )
                                            applyResult(updated, if (member.role == "admin") "Admin removed." else "Admin granted.")
                                        } catch (e: Exception) {
                                            status = e.message ?: "The role could not be changed."
                                        } finally {
                                            busy = false
                                        }
                                    }
                                }
                            ) { Text(if (member.role == "admin") "Dismiss" else "Make admin", fontSize = 10.sp) }
                            IconButton(onClick = { removeTarget = member }, enabled = !busy, modifier = Modifier.size(28.dp)) {
                                Icon(Icons.Filled.Close, contentDescription = "Remove member", tint = FlopramPalette.danger, modifier = Modifier.size(15.dp))
                            }
                        }
                    }
                }
                status?.let {
                    Text(
                        it,
                        color = if (it.contains("saved") || it.contains("added") || it.contains("created") || it.contains("copied") || it.contains("granted") || it.contains("removed")) FlopramPalette.success else FlopramPalette.warning,
                        fontSize = 11.sp
                    )
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { confirmLeave = true },
                        enabled = !busy,
                        modifier = Modifier.weight(1f),
                        shape = FlopramPillShape
                    ) {
                        Icon(Icons.Filled.ExitToApp, contentDescription = null, tint = FlopramPalette.danger, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Leave group", color = FlopramPalette.danger, fontSize = 12.sp)
                    }
                    if (isAdmin) {
                        OutlinedButton(
                            onClick = { confirmDelete = true },
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                            shape = FlopramPillShape
                        ) {
                            Icon(Icons.Filled.Delete, contentDescription = null, tint = FlopramPalette.danger, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Delete group", color = FlopramPalette.danger, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
    if (showGroupSettings) {
        GroupSettingsSheet(chatId = chatId, accountId = accountId,
            onDismiss = { showGroupSettings = false }, onChanged = onChanged)
    }
    if (showGroupPermissions) {
        val memberList = details?.members.orEmpty()
        GroupStatusPermissionsSheet(chatId = chatId, members = memberList, accountId = accountId,
            onDismiss = { showGroupPermissions = false })
    }
    profileContact?.let { contact ->
        UserProfileSheet(
            contact = contact,
            accountId = accountId,
            account = account,
            commonGroups = emptyList(),
            onMessage = { profileContact = null },
            onDismiss = { profileContact = null }
        )
    }
    removeTarget?.let { member ->
        FlopramDialog(
            title = "Remove ${member.username}?",
            message = "They will lose access to this group and its messages.",
            onDismissRequest = { removeTarget = null },
            confirmLabel = "Remove",
            destructive = true,
            onConfirm = {
                removeTarget = null
                busy = true
                scope.launch {
                    try {
                        val updated = GroupInfoApi.removeMember(context, chatId, member.id)
                        applyResult(updated, "${member.username} removed.")
                    } catch (e: Exception) {
                        status = e.message ?: "The member could not be removed."
                    } finally {
                        busy = false
                    }
                }
            }
        )
    }
    if (confirmLeave) {
        FlopramDialog(
            title = "Leave this group?",
            message = "You will stop receiving messages from this group.",
            onDismissRequest = { confirmLeave = false },
            confirmLabel = "Leave",
            destructive = true,
            onConfirm = {
                confirmLeave = false
                busy = true
                scope.launch {
                    try {
                        GroupInfoApi.leave(context, chatId)
                        onLeft()
                    } catch (e: Exception) {
                        status = e.message ?: "You could not leave this group."
                        busy = false
                    }
                }
            }
        )
    }
    if (confirmDelete) {
        FlopramDialog(
            title = "Delete this group?",
            message = "This deletes the group and its messages for every member. This cannot be undone.",
            onDismissRequest = { confirmDelete = false },
            confirmLabel = "Delete",
            destructive = true,
            onConfirm = {
                confirmDelete = false
                busy = true
                scope.launch {
                    try {
                        GroupInfoApi.delete(context, chatId)
                        onLeft()
                    } catch (e: Exception) {
                        status = e.message ?: "The group could not be deleted."
                        busy = false
                    }
                }
            }
        )
    }
}
