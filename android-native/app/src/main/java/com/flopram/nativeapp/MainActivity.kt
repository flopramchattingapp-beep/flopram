package com.flopram.nativeapp

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.content.Context
import android.net.Uri
import android.net.ConnectivityManager
import android.util.Log
import android.widget.Toast
import android.net.NetworkCapabilities
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import okhttp3.MultipartBody
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import androidx.compose.ui.platform.LocalContext
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.util.concurrent.TimeUnit

private val Navy = Color(0xFF04060D)
private val Panel = Color(0xFF0B1120)
private val Blue = Color(0xFF2F7BFF)
private val Cyan = Color(0xFF22D3EE)
private val Muted = Color(0x9EF4F6FB)

class MainActivity : ComponentActivity() {
    var isResumedForAppLock by mutableStateOf(false)
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        FlopramCallManager.initialize(this)
        handleNotificationIntent(intent)
        setContent { FlopramNativeApp() }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleNotificationIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        isResumedForAppLock = true
        AppVisibility.foreground = true
    }

    override fun onPause() {
        AppVisibility.foreground = false
        super.onPause()
    }

    override fun onStop() {
        isResumedForAppLock = false
        super.onStop()
    }

    private fun handleNotificationIntent(intent: Intent?) {
        if (intent == null) return
        // Android Sharesheet targets arrive as ACTION_SEND / SEND_MULTIPLE.
        // Preserve the granted content URIs and hand them to the in-app
        // ShareTargetSheet; nothing is sent until the user chooses a destination.
        if (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE) {
            val shared = ShareInHandler.parse(intent)
            if (shared != null) {
                // A dynamic conversation shortcut includes EXTRA_CHAT_ID. In
                // that case route the shared content straight to that chat;
                // ordinary app-share launches still show the target picker.
                val directChatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID)
                if (!directChatId.isNullOrBlank()) {
                    AppNavigation.pendingShareChatId.value = directChatId
                }
                AppNavigation.pendingShare.value = shared
                intent.removeExtra(Intent.EXTRA_TEXT)
                intent.removeExtra(Intent.EXTRA_SUBJECT)
                intent.removeExtra(Intent.EXTRA_STREAM)
                intent.action = Intent.ACTION_MAIN
                return
            }
        }
        // Call intents must be consumed first: they also carry a chatId, but
        // opening the conversation must not replace the incoming-call screen.
        if (FlopramCallManager.handleCallIntent(this, intent)) return
        val chatId = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID)
        if (chatId.isNullOrBlank()) return
        val title = intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_TITLE).orEmpty()
        AppNavigation.openChat.value = OpenChatRequest(chatId, title)
        FlopramNotifications.cancelChat(this, chatId)
        intent.removeExtra(FlopramNotifications.EXTRA_CHAT_ID)
        intent.removeExtra(FlopramNotifications.EXTRA_CHAT_TITLE)
    }
}

internal data class Account(
    val id: String, val username: String, val email: String, val avatar: String?,
    val country: String? = null, val birthday: String? = null,
    val phone: String? = null,
    val securityNotifications: Boolean = true,
    val twoFactorEnabled: Boolean = false,
    val recoveryEmail: String? = null,
    val blockedUsers: String = "[]",
    val appLockEnabled: Boolean = false,
    val customStatus: String? = null,
    val showReadReceipts: Boolean = true,
    val lastSeenVisibility: String = "everyone",
    val profilePicVisibility: String = "everyone",
    val aboutVisibility: String = "everyone",
    val statusVisibility: String = "everyone",
    val defaultDisappearingDuration: Int = 0,
    val groupsVisibility: String = "everyone",
    val protectIpInCalls: Boolean = false,
    val linkPreviewsDisabled: Boolean = false
)
internal data class NativeChat(
    val id: String,
    val title: String,
    val preview: String,
    val unreadCount: Int = 0,
    val isGroup: Boolean = false,
    val isArchived: Boolean = false,
    val updatedAt: String = "",
    val avatar: String? = null,
    val peerId: String? = null,
    val isMuted: Boolean = false,
    val memberIds: List<String> = emptyList(),
    val pinnedMessageId: String? = null,
    val pinnedText: String? = null,
    val wallpaper: String? = null,
    val disappearingDuration: Int = 0,
    val previewSenderId: String? = null
)
internal data class NativeQuotedStatus(
    val id: String,
    val text: String? = null,
    val mediaUrl: String? = null,
    val mediaType: String? = null,
    val backgroundColor: String? = null,
    val username: String = "Flopram user",
    val groupChatId: String? = null
)

internal data class NativeMessage(
    val id: String,
    val text: String,
    val sender: String,
    val time: String,
    val type: String = "text",
    val fileUrl: String? = null,
    val fileName: String? = null,
    val fileSize: Long? = null,
    val duration: Int? = null,
    val senderId: String? = null,
    val reactions: Map<String, String> = emptyMap(),
    val replyToId: String? = null,
    val replyToText: String? = null,
    val replyToSender: String? = null,
    val quotedStatus: NativeQuotedStatus? = null,
    val edited: Boolean = false,
    val voiceDuration: Int? = null,
    val voiceWaveform: String? = null,
    val forwardedFrom: String? = null,
    val readBy: List<String> = emptyList(),
    val delivered: Boolean = false,
    val isStarred: Boolean = false,
    val chatId: String? = null,
    val viewOnce: Boolean = false,
    val viewedAt: String? = null,
    val locationLat: Double? = null,
    val locationLng: Double? = null,
    val locationLabel: String? = null,
    val contactName: String? = null,
    val contactPhone: String? = null,
    val paymentAmount: Double? = null,
    val paymentNote: String? = null,
    val paymentCurrency: String? = null,
    val createdAtRaw: String = ""
)

/**
 * 4.4.5 — one public catalogue item for the home "From businesses you chat
 * with" section. Parsed from GET /api/catalog/:userId
 * ({ business, categories, items[] }); contract in
 * references/web-android-gap-draft.md §3. priceCents is the canonical price
 * (integer minor units); price is the legacy Float the server dual-writes.
 */
internal data class CatalogueProduct(
    val itemId: String,
    val businessUserId: String,
    val businessName: String,
    val name: String,
    val description: String = "",
    val priceText: String,
    val imageUrl: String? = null,
    val kind: String = "PRODUCT"
)

internal fun formatCataloguePrice(priceCents: Long?, price: Double?, currency: String?): String {
    val code = currency?.takeIf { it.isNotBlank() }.orEmpty()
    val amount = when {
        priceCents != null -> String.format(
            java.util.Locale.US, "%d.%02d",
            priceCents / 100, (priceCents % 100).let { if (it < 0) -it else it }
        )
        price != null -> String.format(java.util.Locale.US, "%.2f", price)
        else -> return if (code.isBlank()) "Price on request" else "$code · price on request"
    }
    return if (code.isBlank()) amount else "$code $amount"
}

internal fun parseCatalogue(catalogue: JSONObject, businessUserId: String, businessName: String): List<CatalogueProduct> = buildList {
    val items = catalogue.optJSONArray("items") ?: JSONArray()
    for (i in 0 until items.length()) {
        val item = items.optJSONObject(i) ?: continue
        val id = item.optString("id")
        val name = item.optString("name")
        if (id.isBlank() || name.isBlank()) continue
        val priceCents = if (item.isNull("priceCents")) null else item.optLong("priceCents")
        val price = if (item.isNull("price")) null else item.optDouble("price")
        add(
            CatalogueProduct(
                itemId = id,
                businessUserId = businessUserId,
                businessName = businessName,
                name = name,
                description = item.optString("description"),
                priceText = formatCataloguePrice(priceCents, price, item.optString("currency")),
                imageUrl = item.optString("imageUrl").takeIf { it.isNotBlank() && it != "null" },
                kind = item.optString("kind").takeIf { it.isNotBlank() } ?: "PRODUCT"
            )
        )
    }
}

internal fun secureSessionPreferences(context: Context) =
    EncryptedSharedPreferences.create(
        context,
        "flopram_secure_session",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

private class TwoFactorRequired(val userId: String) : Exception("Enter your two-step verification PIN.")

private class FlopramApi {
    // External Vercel API rewrites are limited to about 4.5 MiB per request.
    // Keep margin for multipart boundaries and form fields.
    private val maxVercelUploadBytes = 4L * 1024L * 1024L

    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    suspend fun authenticate(path: String, payload: JSONObject): Pair<String, Account> =
        withContext(Dispatchers.IO) {
            val body = payload.toString().toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "auth/" + path)
                .header("Content-Type", "application/json")
                .header("X-Device-Type", "mobile")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                val json = JSONObject(raw.ifBlank { "{}" })
                if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Unable to sign in. Please try again."))
                if (json.optBoolean("requiresTwoFactor")) throw TwoFactorRequired(json.optString("userId"))
                val token = json.optString("token")
                if (token.isBlank()) throw IllegalStateException("The server did not return a session token.")
                val user = json.optJSONObject("user") ?: JSONObject()
                token to Account(user.optString("id"), user.optString("username"), user.optString("email"), user.optString("avatar").takeIf { it.isNotBlank() && it != "null" }, user.optString("localeCountry").takeIf { it.isNotBlank() && it != "null" }, user.optString("dateOfBirth").takeIf { it.isNotBlank() && it != "null" })
            }
        }

    suspend fun saveBusinessProfile(token: String, payload: JSONObject) = withContext(Dispatchers.IO) {
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "auth/business-profile")
            .header("Authorization", "Bearer $token").header("Content-Type", "application/json")
            .put(body).build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Business profile could not be saved."))
        }
    }

    suspend fun requestPasswordReset(email: String) = postAuth("password-reset/request", JSONObject().put("email", email))
    suspend fun confirmPasswordReset(email: String, token: String, password: String) =
        postAuth("password-reset/confirm", JSONObject().put("email", email).put("token", token).put("password", password))

    private suspend fun postAuth(path: String, payload: JSONObject): String = withContext(Dispatchers.IO) {
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "auth/" + path)
            .header("Content-Type", "application/json").post(body).build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Request failed."))
            json.optString("message", "Request completed.")
        }
    }

    suspend fun verifyTwoFactor(userId: String, pin: String): Pair<String, Account> =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("userId", userId).put("pin", pin)
                .toString().toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "auth/security/two-factor/verify")
                .header("Content-Type", "application/json")
                .header("X-Device-Type", "mobile")
                .post(body).build()
            client.newCall(request).execute().use { response ->
                val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
                if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Verification failed."))
                val token = json.optString("token")
                val user = json.optJSONObject("user") ?: JSONObject()
                if (token.isBlank()) throw IllegalStateException("The server did not return a session token.")
                token to Account(user.optString("id"), user.optString("username"), user.optString("email"), user.optString("avatar").takeIf { it.isNotBlank() && it != "null" })
            }
        }

    suspend fun uploadAvatar(token: String, context: Context, uri: Uri) = withContext(Dispatchers.IO) {
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read the selected image.")
        val mediaType = (context.contentResolver.getType(uri) ?: "image/jpeg").toMediaType()
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("avatar", "profile-image", bytes.toRequestBody(mediaType))
            .build()
        val uploadBaseUrl = if (bytes.size.toLong() <= maxVercelUploadBytes) {
            BuildConfig.API_BASE_URL
        } else {
            BuildConfig.UPLOAD_API_BASE_URL
        }
        val request = Request.Builder().url(uploadBaseUrl + "auth/avatar")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(body).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
                throw IllegalStateException(json.optString("error", "Profile photo upload failed."))
            }
        }
    }

    suspend fun performChatListAction(token: String, chatId: String, action: String, enabled: Boolean = false) = withContext(Dispatchers.IO) {
        val path: String
        val method: String
        val payload: JSONObject?
        when (action) {
            "mute" -> { path = "messages/mute/${Uri.encode(chatId)}"; method = "PUT"; payload = JSONObject().put("isMuted", enabled) }
            "archive" -> { path = "chats/${Uri.encode(chatId)}/archive"; method = "PUT"; payload = JSONObject().put("archived", enabled) }
            "clear" -> { path = "messages/clear/${Uri.encode(chatId)}"; method = "DELETE"; payload = null }
            "delete" -> { path = "chats/${Uri.encode(chatId)}"; method = "DELETE"; payload = null }
            "read" -> { path = "messages/read/${Uri.encode(chatId)}"; method = "PUT"; payload = JSONObject() }
            else -> throw IllegalArgumentException("Unknown chat action.")
        }
        val body = payload?.toString()?.toRequestBody("application/json".toMediaType())
        val builder = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
        val request = builder.method(method, body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Chat action could not be completed."))
            json
        }
    }

    suspend fun getBusinessCategories(token: String): JSONArray = getArray(token, "launch/businesses/categories", "Business categories could not be loaded.")

    suspend fun searchBusinesses(token: String, query: String, category: String): JSONArray = withContext(Dispatchers.IO) {
        val params = listOfNotNull(
            query.trim().takeIf { it.isNotEmpty() }?.let { "q=" + java.net.URLEncoder.encode(it, "UTF-8") },
            category.trim().takeIf { it.isNotEmpty() }?.let { "category=" + java.net.URLEncoder.encode(it, "UTF-8") }
        ).joinToString("&")
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "launch/businesses" + if (params.isEmpty()) "" else "?$params")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile").get().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException(JSONObject(raw.ifBlank { "{}" }).optString("error", "Business discovery could not be loaded."))
            JSONArray(raw.ifBlank { "[]" })
        }
    }
    /** 4.4.5 — public business profile by owner id (404 = not a business). */
    suspend fun getBusinessProfile(token: String, userId: String): JSONObject =
        getJson(token, "launch/businesses/" + Uri.encode(userId), "Business profile could not be loaded.")

    /** 4.4.5 — the signed-in user's own business profile (404 = none yet). */
    suspend fun getOwnBusinessProfile(token: String): JSONObject =
        getJson(token, "launch/business-profile", "Business profile could not be loaded.")

    /** 4.4.5 — public catalogue: GET /api/catalog/:userId (published items only). */
    suspend fun getCatalog(token: String, userId: String): JSONObject =
        getJson(token, "catalog/" + Uri.encode(userId), "Catalogue could not be loaded.")

    /** 4.4.5 — invite code for the Invite a friend settings view. */
    suspend fun getInviteCode(token: String): JSONObject =
        getJson(token, "launch/invite-code", "Invite code could not be loaded.")

    /** 4.4.5 — activity feed (orders + bookings) for the Activity settings view. */
    suspend fun getActivity(token: String): JSONObject =
        getJson(token, "activity", "Activity could not be loaded.")

    /** 4.4.5 — Report a problem (Help & Support) → POST /launch/feedback. */
    suspend fun submitFeedback(token: String, message: String): JSONObject =
        postJson(token, "launch/feedback", JSONObject().put("message", message), "Feedback could not be sent.")

    /**
     * 4.4.5 — DELETE /api/auth/account (server/src/routes/auth.ts:376).
     * Deletes the user's messages, chat memberships, statuses and the user
     * row; returns { ok: true }. The UI signs out locally on success.
     */
    suspend fun deleteAccount(token: String): JSONObject =
        authJson(token, "account", "DELETE", fallback = "Account could not be deleted.")

    suspend fun createDirectChat(token: String, peerId: String): String =
        postJson(token, "chats", JSONObject().put("participantId", peerId).put("isGroup", false), "Could not start this chat.")
            .optString("id").takeIf { it.isNotBlank() } ?: throw IllegalStateException("The server did not return a conversation id.")

    suspend fun getChats(token: String): JSONArray = getArray(token, "chats/")
    suspend fun getMessages(token: String, chatId: String): JSONArray = getArray(token, "messages/$chatId")
    suspend fun getStarredMessages(token: String, userId: String): JSONArray = getArray(token, "messages/starred/" + Uri.encode(userId))
    suspend fun getChatMedia(token: String, chatId: String): JSONArray =
        getArray(token, "messages/media/" + Uri.encode(chatId), "Shared media could not be loaded.")
    suspend fun getPayments(token: String): JSONArray = getArray(token, "payments", "Payments could not be loaded.")
    suspend fun getPaymentBalance(token: String): JSONObject = getJson(token, "payments/balance", "Balance could not be loaded.")
    suspend fun getOrders(token: String): JSONArray = getArray(token, "orders", "Orders could not be loaded.")
    suspend fun getOrder(token: String, id: String): JSONObject =
        getJson(token, "orders/" + Uri.encode(id), "This order could not be loaded.")
    suspend fun cancelOrder(token: String, id: String): JSONObject =
        postJson(token, "orders/" + Uri.encode(id) + "/cancel", JSONObject(), "This order could not be cancelled.")
    suspend fun getFolders(token: String): JSONArray = getArray(token, "launch/folders", "Chat folders could not be loaded.")
    suspend fun createFolder(token: String, name: String, emoji: String, chatIds: List<String>): JSONObject =
        postJson(
            token,
            "launch/folders",
            JSONObject().put("name", name).put("emoji", emoji).put("chatIds", JSONArray(chatIds)),
            "This folder could not be created."
        )
    suspend fun updateFolder(token: String, id: String, name: String, emoji: String, chatIds: List<String>): JSONObject =
        putJson(
            token,
            "launch/folders/" + Uri.encode(id),
            JSONObject().put("name", name).put("emoji", emoji).put("chatIds", JSONArray(chatIds)),
            "This folder could not be updated."
        )
    suspend fun deleteFolder(token: String, id: String): JSONObject =
        deleteJson(token, "launch/folders/" + Uri.encode(id), "This folder could not be deleted.")
    suspend fun getCallHistory(token: String): JSONArray = getArray(token, "calls")
    suspend fun getUsers(token: String): JSONArray = getArray(token, "chats/users")

    /** POST /api/auth/contacts — matches phone numbers and email addresses after explicit user consent. */
    suspend fun syncContacts(token: String, phones: JSONArray, emails: JSONArray): JSONArray = withContext(Dispatchers.IO) {
        val body = JSONObject().put("phones", phones).put("emails", emails).toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "auth/contacts")
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
            .post(body)
            .build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching { JSONObject(raw).optString("error") }.getOrNull()
                throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Contacts could not be matched (${response.code}).")
            }
            JSONArray(raw)
        }
    }

    suspend fun getStorage(token: String): JSONObject = getJson(
        token,
        "launch/storage",
        "Storage usage could not be loaded."
    )

    suspend fun getSubscription(token: String): JSONObject = getJson(
        token,
        "launch/subscription",
        "Subscription could not be loaded."
    )

    suspend fun setSubscription(token: String, tier: String): JSONObject = postJson(
        token,
        "launch/subscription",
        JSONObject().put("tier", tier),
        "Subscription could not be updated."
    )

    suspend fun createGhostRoom(token: String, name: String, expiryMinutes: Int): JSONObject =
        postJson(
            token,
            "ghost/create",
            JSONObject().put("name", name).put("expiryMinutes", expiryMinutes),
            "Ghost room could not be created."
        )

    suspend fun joinGhostRoom(token: String, roomId: String, code: String): JSONObject =
        postJson(
            token,
            "ghost/join",
            JSONObject().put("roomId", roomId).put("ghostCode", code),
            "Could not join this Ghost room."
        )

    suspend fun getGhostMessages(token: String, roomId: String): JSONObject =
        getJson(
            token,
            "ghost/${Uri.encode(roomId)}/messages",
            "Ghost room messages could not be loaded."
        )

    suspend fun sendGhostMessage(token: String, roomId: String, text: String): JSONObject =
        postJson(
            token,
            "ghost/${Uri.encode(roomId)}/send",
            JSONObject().put("text", text),
            "Ghost message could not be sent."
        )

    suspend fun revealGhostRoom(token: String, roomId: String): JSONObject =
        postJson(
            token,
            "ghost/${Uri.encode(roomId)}/reveal",
            JSONObject(),
            "Ghost room identities could not be revealed."
        )

    private suspend fun getJson(
        token: String,
        path: String,
        errorMessage: String
    ): JSONObject = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
            .get().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", errorMessage))
            }
            json
        }
    }
    suspend fun getStatuses(token: String): JSONArray = getArray(token, "statuses", "Could not load updates.")
    suspend fun getStatusViews(token: String, statusId: String): JSONArray =
        getArray(token, "statuses/" + Uri.encode(statusId) + "/views", "Views could not be loaded.")
    suspend fun getGroupStatuses(token: String, chatId: String): JSONArray =
        getArray(token, "group-statuses/chat/" + Uri.encode(chatId), "Group updates could not be loaded.")
    suspend fun analyzeAi(token: String, message: String, context: String): JSONObject =
        postJson(
            token,
            "ai/analyze",
            JSONObject().put("message", message).put("context", context),
            "Flopram AI could not analyze this message."
        )

    suspend fun suggestAi(token: String, messages: JSONArray): JSONObject =
        postJson(
            token,
            "ai/suggest",
            JSONObject().put("messages", messages),
            "Smart replies could not be generated."
        )

    suspend fun translateAi(token: String, message: String, targetLanguage: String): JSONObject =
        postJson(
            token,
            "ai/translate",
            JSONObject().put("message", message).put("targetLanguage", targetLanguage),
            "Translation is unavailable. This feature may require a Premium plan."
        )

    suspend fun getCommunities(token: String): JSONObject =
        getJson(token, "communities", "Could not load communities.")

    suspend fun getCommunity(token: String, id: String): JSONObject =
        getJson(token, "communities/${Uri.encode(id)}", "Could not load this community.")

    suspend fun joinCommunity(token: String, id: String): JSONObject =
        postJson(token, "communities/${Uri.encode(id)}/join", JSONObject(), "Could not join this community.")

    suspend fun leaveCommunity(token: String, id: String): JSONObject =
        postJson(token, "communities/${Uri.encode(id)}/leave", JSONObject(), "Could not leave this community.")

    suspend fun createCommunity(token: String, name: String, description: String): JSONObject =
        saveCommunityMultipart(token, null, name, description, null)

    suspend fun updateCommunity(
        token: String,
        context: Context,
        id: String,
        name: String,
        description: String,
        avatarUri: Uri?
    ): JSONObject = saveCommunityMultipart(token, id, name, description, avatarUri, context)

    private suspend fun saveCommunityMultipart(
        token: String,
        id: String?,
        name: String,
        description: String,
        avatarUri: Uri?,
        context: Context? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        val avatarBytes = avatarUri?.let { uri ->
            context?.contentResolver?.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IllegalStateException("Could not read the selected community photo.")
        }
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("name", name.trim())
            .addFormDataPart("description", description.trim())
        if (avatarBytes != null) {
            val mime = (context?.contentResolver?.getType(avatarUri) ?: "image/jpeg").toMediaType()
            form.addFormDataPart("avatar", "community-photo", avatarBytes.toRequestBody(mime))
        }
        val base = if ((avatarBytes?.size ?: 0) <= maxVercelUploadBytes) {
            BuildConfig.API_BASE_URL
        } else {
            BuildConfig.UPLOAD_API_BASE_URL
        }
        val url = if (id == null) base + "communities" else base + "communities/" + Uri.encode(id)
        val builder = Request.Builder().url(url)
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
        val request = if (id == null) {
            builder.post(form.build()).build()
        } else {
            builder.put(form.build()).build()
        }
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(
                    json.optString(
                        "error",
                        if (id == null) "Community could not be created." else "Community could not be updated."
                    )
                )
            }
            json
        }
    }

    suspend fun deleteCommunity(token: String, id: String) {
        deleteJson(token, "communities/${Uri.encode(id)}", "Community could not be deleted.")
    }

    suspend fun addCommunityMembers(token: String, id: String, userIds: List<String>): JSONObject =
        postJson(
            token,
            "communities/${Uri.encode(id)}/members",
            JSONObject().put("userIds", JSONArray(userIds)),
            "Could not add community members."
        )

    suspend fun removeCommunityMember(token: String, id: String, userId: String) {
        deleteJson(
            token,
            "communities/${Uri.encode(id)}/members/${Uri.encode(userId)}",
            "Could not remove this member."
        )
    }

    suspend fun addCommunityGroup(token: String, id: String, chatId: String): JSONObject =
        postJson(
            token,
            "communities/${Uri.encode(id)}/groups",
            JSONObject().put("chatId", chatId),
            "Could not link this group."
        )

    suspend fun removeCommunityGroup(token: String, id: String, chatId: String) {
        deleteJson(
            token,
            "communities/${Uri.encode(id)}/groups/${Uri.encode(chatId)}",
            "Could not unlink this group."
        )
    }

    suspend fun grantAnnouncementRights(token: String, id: String, memberId: String): JSONObject =
        postJson(
            token,
            "communities/${Uri.encode(id)}/announcement/${Uri.encode(memberId)}/grant",
            JSONObject(),
            "Could not grant announcement posting."
        )

    suspend fun revokeAnnouncementRights(token: String, id: String, memberId: String): JSONObject =
        postJson(
            token,
            "communities/${Uri.encode(id)}/announcement/${Uri.encode(memberId)}/revoke",
            JSONObject(),
            "Could not revoke announcement posting."
        )

    suspend fun getUserPersonalChannel(token: String, userId: String): JSONObject =
        getJson(token, "channels/user/${Uri.encode(userId)}/personal", "Could not load this user's channel.")

    suspend fun getMyChannels(token: String): JSONArray =
        getArray(token, "channels/my", "Could not load your channels.")
    suspend fun getChannelMessages(token: String, channelId: String): JSONArray =
        getArray(token, "channels/$channelId/messages", "Could not load channel posts.")

    suspend fun discoverChannels(token: String, search: String): JSONArray = withContext(Dispatchers.IO) {
        val encoded = java.net.URLEncoder.encode(search, "UTF-8")
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "channels?search=" + encoded)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile").get().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException("Could not load channels.")
            JSONObject(raw.ifBlank { "{}" }).optJSONArray("channels") ?: JSONArray()
        }
    }

    suspend fun followChannel(token: String, channelId: String) {
        postJson(token, "channels/$channelId/follow", JSONObject(), "Could not follow the channel.")
    }

    suspend fun unfollowChannel(token: String, channelId: String) {
        postJson(token, "channels/$channelId/unfollow", JSONObject(), "Could not unfollow the channel.")
    }

    suspend fun sendChannelMessage(token: String, channelId: String, text: String): JSONObject =
        postJson(
            token,
            "channels/$channelId/messages",
            JSONObject().put("text", text).put("type", "text"),
            "Post could not be sent."
        )

    suspend fun saveChannel(
        token: String,
        context: Context,
        channelId: String?,
        name: String,
        description: String,
        avatarUri: Uri?
    ): JSONObject = withContext(Dispatchers.IO) {
        val avatarBytes = avatarUri?.let { uri ->
            context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IllegalStateException("Could not read the selected channel photo.")
        }
        val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("name", name)
            .addFormDataPart("description", description)
        if (avatarBytes != null) {
            val mime = (context.contentResolver.getType(avatarUri) ?: "image/jpeg").toMediaType()
            builder.addFormDataPart(
                "avatar",
                "channel-photo",
                avatarBytes.toRequestBody(mime)
            )
        }
        val uploadBase = if ((avatarBytes?.size ?: 0) <= maxVercelUploadBytes) {
            BuildConfig.API_BASE_URL
        } else {
            BuildConfig.UPLOAD_API_BASE_URL
        }
        val url = if (channelId == null) uploadBase + "channels" else uploadBase + "channels/" + Uri.encode(channelId)
        val requestBuilder = Request.Builder().url(url)
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
        val request = if (channelId == null) {
            requestBuilder.post(builder.build()).build()
        } else {
            requestBuilder.put(builder.build()).build()
        }
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "The channel could not be saved."))
            }
            json
        }
    }

    suspend fun deleteChannel(token: String, channelId: String) {
        deleteJson(token, "channels/" + Uri.encode(channelId), "This channel could not be deleted.")
    }

    suspend fun sendChannelAttachment(
        token: String,
        channelId: String,
        context: Context,
        uri: Uri,
        text: String
    ): JSONObject = withContext(Dispatchers.IO) {
        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not read the selected attachment.")
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", "channel-attachment", bytes.toRequestBody(mime.toMediaType()))
        if (text.isNotBlank()) form.addFormDataPart("text", text)
        val uploadBase = if (bytes.size.toLong() <= maxVercelUploadBytes) {
            BuildConfig.API_BASE_URL
        } else {
            BuildConfig.UPLOAD_API_BASE_URL
        }
        val request = Request.Builder().url(uploadBase + "channels/" + Uri.encode(channelId) + "/messages")
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
            .post(form.build()).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "The attachment could not be posted."))
            }
            json
        }
    }

    private suspend fun getArray(
        token: String,
        path: String,
        errorMessage: String = "Could not sync conversations."
    ): JSONArray = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile").get().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IllegalStateException(errorMessage)
            JSONArray(raw.ifBlank { "[]" })
        }
    }

    suspend fun createStatus(
        token: String,
        context: Context,
        text: String,
        backgroundColor: String,
        mediaUri: Uri?,
        audience: StatusAudience = StatusAudience()
    ): JSONObject = withContext(Dispatchers.IO) {
        val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("text", text)
            .addFormDataPart("backgroundColor", backgroundColor)
        if (audience.choice != StatusAudienceChoice.EVERYONE) {
            builder.addFormDataPart("audience", audience.choice.name.lowercase())
            builder.addFormDataPart("audienceUserIds", JSONArray(audience.userIds).toString())
        }
        var temporaryFile: File? = null
        try {
            if (mediaUri != null) {
                val mediaType = (context.contentResolver.getType(mediaUri) ?: "application/octet-stream")
                    .toMediaType()
                // Stream through a cache file instead of reading the whole
                // selection into memory: status videos can be tens of MB.
                val file = File.createTempFile("flopram-status-", ".media", context.cacheDir)
                temporaryFile = file
                context.contentResolver.openInputStream(mediaUri)?.use { input ->
                    file.outputStream().use { output -> input.copyTo(output) }
                } ?: throw IllegalStateException("Could not read the selected media.")
                builder.addFormDataPart("media", "status-media", file.asRequestBody(mediaType))
            }
            val uploadBaseUrl = if ((temporaryFile?.length() ?: 0L) <= maxVercelUploadBytes) {
                BuildConfig.API_BASE_URL
            } else {
                BuildConfig.UPLOAD_API_BASE_URL
            }
            val request = Request.Builder().url(uploadBaseUrl + "statuses")
                .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
                .post(builder.build()).build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                val json = JSONObject(raw.ifBlank { "{}" })
                if (!response.isSuccessful) {
                    throw IllegalStateException(json.optString("error", "Status could not be shared."))
                }
                json
            }
        } finally {
            temporaryFile?.delete()
        }
    }

    suspend fun markStatusViewed(token: String, statusId: String) {
        postJson(token, "statuses/$statusId/view", JSONObject(), "Could not mark the update as viewed.")
    }

    suspend fun likeStatus(token: String, statusId: String): JSONObject =
        postJson(token, "statuses/$statusId/like", JSONObject(), "Could not update the like.")

    suspend fun deleteStatus(token: String, statusId: String) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "statuses/$statusId")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .delete().build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Status could not be deleted."))
            }
        }
    }

    private suspend fun postJson(
        token: String,
        path: String,
        payload: JSONObject,
        errorMessage: String
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .post(body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", errorMessage))
            }
            json
        }
    }

    private suspend fun putJson(
        token: String,
        path: String,
        payload: JSONObject,
        errorMessage: String
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", errorMessage))
            }
            json
        }
    }

    private suspend fun deleteJson(
        token: String,
        path: String,
        errorMessage: String
    ): JSONObject = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + path)
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .delete().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", errorMessage))
            }
            json
        }
    }

    suspend fun sendAttachmentFile(token: String, chatId: String, file: File, mimeType: String, voiceDuration: Int? = null): JSONObject = withContext(Dispatchers.IO) {
        val form = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("file", file.name, file.asRequestBody(mimeType.toMediaType()))
        if (voiceDuration != null) form.addFormDataPart("voiceDuration", voiceDuration.toString())
        val uploadBase = if (file.length() <= maxVercelUploadBytes) BuildConfig.API_BASE_URL else BuildConfig.UPLOAD_API_BASE_URL
        val request = Request.Builder().url(uploadBase + "messages/" + Uri.encode(chatId))
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .post(form.build()).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Attachment could not be sent."))
            json
        }
    }

    suspend fun sendAttachmentUri(token: String, chatId: String, context: Context, uri: Uri): JSONObject = withContext(Dispatchers.IO) {
        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
        val name = runCatching {
            context.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
        }.getOrNull() ?: "shared-file"
        val temp = File.createTempFile("flopram-share-", ".upload", context.cacheDir)
        try {
            context.contentResolver.openInputStream(uri)?.use { input -> temp.outputStream().use { output -> input.copyTo(output) } }
                ?: throw IllegalStateException("Could not read the selected file.")
            sendAttachmentFile(token, chatId, temp, mime)
        } finally { temp.delete() }
    }
    suspend fun sendMessage(
        token: String,
        chatId: String,
        text: String,
        replyToId: String? = null,
        quotedStatusId: String? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        val payload = JSONObject().put("text", text).put("type", "text")
        if (replyToId != null) payload.put("replyToId", replyToId)
        if (quotedStatusId != null) payload.put("quotedStatusId", quotedStatusId)
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "messages/$chatId")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .post(body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Message could not be sent."))
            json
        }
    }

    suspend fun editMessage(token: String, messageId: String, text: String): JSONObject = withContext(Dispatchers.IO) {
        val body = JSONObject().put("text", text).toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(messageId) + "/edit")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "The message could not be edited."))
            json
        }
    }

    suspend fun forwardMessage(token: String, messageId: String, targetChatIds: List<String>): JSONArray = withContext(Dispatchers.IO) {
        val payload = JSONObject().put("targetChatIds", JSONArray(targetChatIds))
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "messages/forward/" + Uri.encode(messageId))
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .post(body).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val json = runCatching { JSONObject(raw) }.getOrNull()
                throw IllegalStateException(json?.optString("error") ?: "The message could not be forwarded.")
            }
            runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
        }
    }

    suspend fun starMessage(token: String, messageId: String): Boolean = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "messages/" + Uri.encode(messageId) + "/star")
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(JSONObject().toString().toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "The message could not be starred."))
            json.optBoolean("starred", false)
        }
    }

    suspend fun pinMessage(token: String, chatId: String, messageId: String?): JSONObject = withContext(Dispatchers.IO) {
        val target = messageId ?: "null"
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "messages/pin/" + Uri.encode(chatId) + "/" + Uri.encode(target))
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(JSONObject().toString().toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "The message could not be pinned."))
            json
        }
    }

    suspend fun markChatRead(token: String, chatId: String) = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(BuildConfig.API_BASE_URL + "messages/read/" + Uri.encode(chatId))
            .header("Authorization", "Bearer $token").header("X-Device-Type", "mobile")
            .put(JSONObject().toString().toRequestBody("application/json".toMediaType())).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                val json = runCatching { JSONObject(response.body?.string().orEmpty()) }.getOrNull()
                throw IllegalStateException(json?.optString("error") ?: "Could not mark the chat as read.")
            }
        }
    }

    suspend fun createGroupChat(token: String, name: String, userIds: List<String>): String = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("participantIds", JSONArray(userIds))
            .put("isGroup", true)
            .put("name", name)
        postJson(token, "chats", payload, "The group could not be created.")
            .optString("id")
            .takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("The server did not return a conversation id.")
    }

    suspend fun updatePrivacy(token: String, payload: JSONObject): Account = withContext(Dispatchers.IO) {
        val body = payload.toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "auth/profile")
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
            .put(body).build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", "Privacy settings could not be saved."))
            accountFromJson(json)
        }
    }

    suspend fun requestDevicePairing(): JSONObject = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("deviceName", "Android companion · " + Build.MODEL.take(40))
            .put("platform", "android")
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "devices/pair/request")
            .header("Content-Type", "application/json")
            .header("X-Device-Type", "mobile")
            .post(payload.toString().toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Could not create a device-link code."))
            }
            json
        }
    }

    suspend fun devicePairingStatus(ticketId: String, code: String): JSONObject = withContext(Dispatchers.IO) {
        val url = BuildConfig.API_BASE_URL + "devices/pair/status?ticket=" +
            Uri.encode(ticketId) + "&code=" + Uri.encode(code)
        val request = Request.Builder()
            .url(url)
            .header("X-Device-Type", "mobile")
            .get()
            .build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful && response.code != 410) {
                throw IllegalStateException(json.optString("error", "Could not check device-link approval."))
            }
            json
        }
    }

    suspend fun profile(token: String): Account = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "auth/me")
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
            .get().build()
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException("Signed in, but account details could not be refreshed.")
            accountFromJson(json)
        }
    }

    private suspend fun authJson(
        token: String,
        path: String,
        method: String,
        payload: JSONObject? = null,
        fallback: String = "Account settings could not be updated."
    ): JSONObject = withContext(Dispatchers.IO) {
        val body = payload?.toString()?.toRequestBody("application/json".toMediaType())
        val builder = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "auth/" + path)
            .header("Authorization", "Bearer $token")
            .header("X-Device-Type", "mobile")
        val request = when (method) {
            "GET" -> builder.get().build()
            "DELETE" -> builder.method("DELETE", null).build()
            else -> builder.method(method, body ?: JSONObject().toString().toRequestBody("application/json".toMediaType())).build()
        }
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            val json = JSONObject(raw.ifBlank { "{}" })
            if (!response.isSuccessful) throw IllegalStateException(json.optString("error", fallback))
            json
        }
    }

    suspend fun setSecurityNotifications(token: String, enabled: Boolean) =
        authJson(token, "security/notifications", "PUT", JSONObject().put("enabled", enabled))

    suspend fun setTwoFactor(token: String, enabled: Boolean, pin: String = "", recoveryEmail: String = "") =
        authJson(
            token,
            "security/two-factor",
            "PUT",
            JSONObject().put("enabled", enabled).put("pin", pin).put("recoveryEmail", recoveryEmail)
        )

    suspend fun changeNumber(token: String, phone: String) =
        authJson(token, "security/change-number", "PUT", JSONObject().put("phone", phone))

    suspend fun setAppLock(token: String, enabled: Boolean, pin: String = "") =
        authJson(
            token,
            "app-lock",
            "PUT",
            JSONObject().put("enabled", enabled).put("pin", pin)
        )

    suspend fun verifyAppLock(email: String, pin: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().put("email", email).put("pin", pin)
            .toString().toRequestBody("application/json".toMediaType())
        val request = Request.Builder()
            .url(BuildConfig.API_BASE_URL + "auth/app-lock/verify")
            .header("Content-Type", "application/json")
            .header("X-Device-Type", "mobile")
            .post(body)
            .build()
        client.newCall(request).execute().use { response ->
            val json = JSONObject(response.body?.string().orEmpty().ifBlank { "{}" })
            if (!response.isSuccessful) {
                throw IllegalStateException(json.optString("error", "The app-lock PIN was not accepted."))
            }
            if (!json.optBoolean("ok")) throw IllegalStateException("The app-lock PIN was not accepted.")
        }
    }

    suspend fun requestAccountInfo(token: String) =
        authJson(token, "security/request-info", "GET", fallback = "Account report could not be created.")

    suspend fun getLinkedDevices(token: String): JSONArray =
        getArray(token, "auth/devices", "Could not load linked devices.")

    suspend fun revokeLinkedDevice(token: String, deviceId: String) =
        authJson(token, "devices/" + Uri.encode(deviceId), "DELETE", fallback = "Linked device could not be removed.")

    suspend fun approveDeviceLink(token: String, code: String): JSONObject =
        postJson(token, "devices/pair/approve", JSONObject().put("code", code), "This device could not be linked.")

    suspend fun denyDeviceLink(token: String, code: String): JSONObject =
        postJson(token, "devices/pair/deny", JSONObject().put("code", code), "This device request could not be denied.")

}

@Composable
private fun FlopramNativeApp() {
    val context = LocalContext.current
    val sessionPrefs = remember(context) { secureSessionPreferences(context) }
    val offlineStore = remember(context) { OfflineStore(context) }
    val api = remember { FlopramApi() }
    val scope = rememberCoroutineScope()
    var page by remember { mutableStateOf("welcome") }
    var username by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var country by remember { mutableStateOf("") }
    var birthday by remember { mutableStateOf("") }
    var selectedAvatar by remember { mutableStateOf<Uri?>(null) }
    var editingAvatar by remember { mutableStateOf<Uri?>(null) }
    var businessName by remember { mutableStateOf("") }
    var businessCategory by remember { mutableStateOf("") }
    var businessDescription by remember { mutableStateOf("") }
    var businessAddress by remember { mutableStateOf("") }
    var businessWebsite by remember { mutableStateOf("") }
    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { picked ->
        if (picked != null) editingAvatar = picked
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    var password by remember { mutableStateOf("") }
    var twoFactorPin by remember { mutableStateOf("") }
    var resetToken by remember { mutableStateOf("") }
    var resetPassword by remember { mutableStateOf("") }
    var pendingTwoFactorUserId by remember { mutableStateOf("") }
    var visiblePassword by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    // 4.4.5 — stepped auth state. The old single form never explained why
    // its primary button was greyed out; every step now validates before
    // advancing and names the missing/invalid field.
    var registerStep by remember { mutableIntStateOf(1) }
    var usernameError by remember { mutableStateOf<String?>(null) }
    var emailError by remember { mutableStateOf<String?>(null) }
    var passwordError by remember { mutableStateOf<String?>(null) }
    var birthdayError by remember { mutableStateOf<String?>(null) }
    var businessError by remember { mutableStateOf<String?>(null) }
    var authBlocker by remember { mutableStateOf<String?>(null) }
    var authErrorIsNetwork by remember { mutableStateOf(false) }
    var pairTicketId by remember { mutableStateOf("") }
    var pairCode by remember { mutableStateOf("") }
    var pairExpiresAt by remember { mutableStateOf("") }
    var pairError by remember { mutableStateOf<String?>(null) }
    var pairBusy by remember { mutableStateOf(false) }
    var pairGeneration by remember { mutableIntStateOf(0) }
    // Hydrate the last known account immediately when a token is present so
    // a slow or temporarily unreachable profile endpoint cannot send users
    // back to the welcome/login screen on every app launch.
    var account by remember(sessionPrefs) {
        mutableStateOf(
            runCatching {
                if (!sessionPrefs.getString("access_token", null).isNullOrBlank()) {
                    loadCachedAccount(sessionPrefs)
                } else null
            }.getOrNull()
        )
    }
    var sessionRestoreComplete by remember { mutableStateOf(false) }
    LaunchedEffect(page, pairGeneration) {
        if (page != "link") return@LaunchedEffect
        pairBusy = true
        pairError = null
        pairTicketId = ""
        pairCode = ""
        pairExpiresAt = ""
        try {
            val ticket = api.requestDevicePairing()
            val ticketId = ticket.optString("ticketId")
            val code = ticket.optString("code")
            if (ticketId.isBlank() || code.isBlank()) {
                throw IllegalStateException("The server did not return a valid device-link code.")
            }
            pairTicketId = ticketId
            pairCode = code
            pairExpiresAt = ticket.optString("expiresAt")
            pairBusy = false
            val expiryMillis = runCatching {
                java.time.Instant.parse(pairExpiresAt).toEpochMilli()
            }.getOrDefault(System.currentTimeMillis() + 5 * 60 * 1000L)
            while (page == "link" && System.currentTimeMillis() < expiryMillis) {
                delay(2_000)
                try {
                    val status = api.devicePairingStatus(ticketId, code)
                    when (status.optString("status")) {
                        "approved" -> {
                            val linkedToken = status.optString("token")
                            if (linkedToken.isBlank()) {
                                throw IllegalStateException("The primary device approved the link but no session was returned.")
                            }
                            sessionPrefs.edit().putString("access_token", linkedToken).apply()
                            val linkedAccount = runCatching { api.profile(linkedToken) }
                                .getOrElse { accountFromJson(status.optJSONObject("user") ?: JSONObject()) }
                            account = linkedAccount
                            saveCachedAccount(sessionPrefs, linkedAccount)
                            page = "home"
                            return@LaunchedEffect
                        }
                        "denied" -> {
                            pairError = "The request was declined on your primary device. Get a new code to try again."
                            return@LaunchedEffect
                        }
                        "expired", "consumed" -> {
                            pairError = "This code has expired or has already been used. Get a new code."
                            return@LaunchedEffect
                        }
                    }
                } catch (_: Exception) {
                    // Keep the ticket alive through short network interruptions.
                }
            }
            if (page == "link" && pairError == null) {
                pairError = "This code has expired. Get a new one to continue."
            }
        } catch (e: Exception) {
            pairError = friendlyAuthError(e) ?: (e.message ?: "Could not create a device-link code.")
        } finally {
            pairBusy = false
        }
    }
    val lockActivity = context as? MainActivity
    val lockActivityResumed by remember(lockActivity) {
        derivedStateOf { lockActivity?.isResumedForAppLock ?: true }
    }
    var appLockUnlocked by remember(account?.id) {
        mutableStateOf(account?.appLockEnabled != true)
    }
    var appLockPin by remember { mutableStateOf("") }
    var appLockError by remember { mutableStateOf<String?>(null) }
    var appLockBusy by remember { mutableStateOf(false) }
    LaunchedEffect(lockActivityResumed, account?.appLockEnabled) {
        if (!lockActivityResumed && account?.appLockEnabled == true) {
            appLockUnlocked = false
            appLockPin = ""
            appLockError = null
        }
    }
    var chats by remember { mutableStateOf(listOf<NativeChat>()) }
    // 4.4.5 — home catalogue ("From businesses you chat with").
    var catalogueProducts by remember { mutableStateOf(listOf<CatalogueProduct>()) }
    var catalogueLoading by remember { mutableStateOf(false) }
    var catalogueAttemptedPeers by remember { mutableStateOf<Set<String>>(emptySet()) }
    var callHistory by remember { mutableStateOf(listOf<NativeCallRecord>()) }
    var contacts by remember { mutableStateOf(listOf<NativeContact>()) }
    var callsLoadError by remember { mutableStateOf<String?>(null) }
    var selectedChat by remember { mutableStateOf<NativeChat?>(null) }
    var messages by remember { mutableStateOf(listOf<NativeMessage>()) }
    var pendingMessages by remember { mutableStateOf(listOf<JSONObject>()) }
    var messageDraft by remember { mutableStateOf("") }
    var typingByChat by remember { mutableStateOf(mapOf<String, Pair<String, Boolean>>()) }
    var typingEpochByChat by remember { mutableStateOf(mapOf<String, Int>()) }
    var typingRevision by remember { mutableIntStateOf(0) }
    var chatError by remember { mutableStateOf<String?>(null) }
    var statusGroups by remember { mutableStateOf(listOf<NativeStatusGroup>()) }
    var statusesLoading by remember { mutableStateOf(false) }
    var statusesError by remember { mutableStateOf<String?>(null) }
    var groupStatusGroups by remember { mutableStateOf(listOf<NativeStatusGroup>()) }
    var groupStatusesLoading by remember { mutableStateOf(false) }
    var groupStatusesError by remember { mutableStateOf<String?>(null) }
    var groupStatusRefresh by remember { mutableIntStateOf(0) }
    var groupLikeBusyIds by remember { mutableStateOf(emptySet<String>()) }
    var myChannels by remember { mutableStateOf(listOf<NativeChannel>()) }
    var discoverChannels by remember { mutableStateOf(listOf<NativeChannel>()) }
    var channelsLoading by remember { mutableStateOf(false) }
    var channelsError by remember { mutableStateOf<String?>(null) }
    var selectedChannel by remember { mutableStateOf<NativeChannel?>(null) }
    var channelMessages by remember { mutableStateOf(listOf<NativeChannelMessage>()) }
    var channelMessagesLoading by remember { mutableStateOf(false) }
    var channelDraft by remember { mutableStateOf("") }
    var channelError by remember { mutableStateOf<String?>(null) }
    val openChatRequest by AppNavigation.openChat.collectAsState()

    LaunchedEffect(Unit) {
        val savedToken = sessionPrefs.getString("access_token", null)
        if (savedToken.isNullOrBlank()) {
            account = null
            sessionRestoreComplete = true
            return@LaunchedEffect
        }
        busy = true
        try {
            val restored = api.profile(savedToken)
            account = restored
            // The server is authoritative: don't trust an older cached "off" value.
            appLockUnlocked = !restored.appLockEnabled
            saveCachedAccount(sessionPrefs, restored)
        } catch (_: Exception) {
            val cached = loadCachedAccount(sessionPrefs)
            if (cached != null) {
                account = cached
                chatError = "Offline mode: showing conversations saved on this device."
            }
            // Keep the token. A temporary API outage must not sign the user out.
        } finally {
            busy = false
            sessionRestoreComplete = true
        }
    }

    LaunchedEffect(account?.id) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        chats = parseChats(offlineStore.readChats(), account?.id.orEmpty())
        try {
            val fresh = api.getChats(token)
            offlineStore.cacheChats(fresh)
            chats = parseChats(fresh, account?.id.orEmpty())
            chatError = null
        } catch (_: Exception) {
            chatError = "Showing saved conversations. Connect to the internet to sync."
        }
    }

    // 4.4.5 — home catalogue: for the user's 1-1 chats, resolve the peers
    // that have business profiles and fetch their public catalogues
    // (GET /api/catalog/:userId). Cached catalogues render first (offline);
    // each peer is attempted once per sign-in so a chat refresh does not
    // re-fire the lookups. A 404 from either call means "not a business".
    LaunchedEffect(account?.id, chats) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        val peers = chats.filter { !it.isGroup && it.peerId != null }
            .map { it.peerId!! }.distinct().take(8)
        val fresh = peers.filter { it !in catalogueAttemptedPeers }
        if (fresh.isEmpty()) return@LaunchedEffect
        catalogueAttemptedPeers = catalogueAttemptedPeers + fresh
        if (catalogueProducts.isEmpty()) {
            runCatching {
                val cached = offlineStore.readCatalogues()
                val parsed = buildList {
                    for (i in 0 until cached.length()) {
                        val entry = cached.optJSONObject(i) ?: continue
                        val business = entry.optJSONObject("business") ?: continue
                        val userId = business.optString("userId")
                        val name = business.optString("businessName")
                        if (userId.isNotBlank()) addAll(parseCatalogue(entry, userId, name))
                    }
                }
                if (parsed.isNotEmpty()) catalogueProducts = parsed.take(12)
            }
        }
        catalogueLoading = true
        try {
            val found = coroutineScope {
                fresh.map { peerId ->
                    async {
                        runCatching {
                            val profile = api.getBusinessProfile(token, peerId)
                            val businessName = profile.optString("businessName")
                                .takeIf { it.isNotBlank() }
                                ?: profile.optString("username").orEmpty()
                            val catalogue = api.getCatalog(token, peerId)
                            offlineStore.cacheCatalogue(peerId, catalogue)
                            parseCatalogue(catalogue, peerId, businessName).take(3)
                        }.getOrElse { emptyList() }
                    }
                }.awaitAll().flatten()
            }
            if (found.isNotEmpty()) {
                catalogueProducts = (catalogueProducts + found)
                    .distinctBy { it.itemId }.take(12)
            }
        } finally {
            catalogueLoading = false
        }
    }

    LaunchedEffect(account?.id) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        try {
            callHistory = parseCallHistory(api.getCallHistory(token), account?.id.orEmpty())
            callsLoadError = null
        } catch (e: Exception) {
            callsLoadError = e.message ?: "Could not load call history."
        }
        try {
            contacts = parseContacts(api.getUsers(token), account?.id.orEmpty())
        } catch (e: Exception) {
            if (callsLoadError == null) callsLoadError = e.message ?: "Could not load contacts."
        }
    }

    LaunchedEffect(account?.id) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        statusesLoading = true
        try {
            statusGroups = parseStatusGroups(api.getStatuses(token), account?.id.orEmpty())
            statusesError = null
        } catch (e: Exception) {
            statusesError = e.message ?: "Could not load updates."
        } finally {
            statusesLoading = false
        }
    }

    // Socket events provide instant updates. This low-frequency fallback only
    // reconciles missed chat/status changes after background or poor-network gaps.
    LaunchedEffect(account?.id) {
        val userId = account?.id ?: return@LaunchedEffect
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        while (true) {
            delay(60_000)
            if (!isDeviceOnline(context)) continue
            runCatching { api.getChats(token) }.onSuccess { fresh ->
                offlineStore.cacheChats(fresh)
                chats = parseChats(fresh, userId)
            }
            runCatching { api.getStatuses(token) }.onSuccess { fresh ->
                statusGroups = parseStatusGroups(fresh, userId)
                statusesError = null
            }
        }
    }

    // Keep the currently open conversation reconciled if a socket event was
    // missed during a temporary disconnect. Run only while online and only for
    // the active chat to avoid frequent background network traffic.
    LaunchedEffect(selectedChat?.id, account?.id) {
        val chatId = selectedChat?.id ?: return@LaunchedEffect
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        while (true) {
            delay(60_000)
            if (!isDeviceOnline(context)) continue
            runCatching { api.getMessages(token, chatId) }.onSuccess { fresh ->
                if (selectedChat?.id == chatId) {
                    offlineStore.cacheMessages(chatId, fresh)
                    messages = parseMessages(fresh)
                    chatError = null
                    FlopramNotificationService.markRead(chatId)
                }
            }
        }
    }

    LaunchedEffect(account?.id, chats.filter { it.isGroup }.joinToString { it.id }, groupStatusRefresh) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        val groups = chats.filter { it.isGroup }
        if (groups.isEmpty()) {
            groupStatusGroups = emptyList()
            groupStatusesLoading = false
            return@LaunchedEffect
        }
        groupStatusesLoading = true
        try {
            val feeds = coroutineScope {
                groups.map { chat ->
                    async {
                        chat to runCatching { api.getGroupStatuses(token, chat.id) }.getOrElse { JSONArray() }
                    }
                }.awaitAll()
            }
            groupStatusGroups = parseGroupStatusFeeds(feeds, account?.id.orEmpty())
            groupStatusesError = null
        } catch (e: Exception) {
            groupStatusesError = e.message ?: "Group updates could not be loaded."
        } finally {
            groupStatusesLoading = false
        }
    }

    LaunchedEffect(account?.id) {
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        channelsLoading = true
        try {
            myChannels = parseChannels(api.getMyChannels(token), account?.id.orEmpty())
            discoverChannels = parseChannels(api.discoverChannels(token, ""), account?.id.orEmpty())
            channelsError = null
        } catch (e: Exception) {
            channelsError = e.message ?: "Could not load channels."
        } finally {
            channelsLoading = false
        }
    }

    LaunchedEffect(selectedChannel?.id, account?.id) {
        val channel = selectedChannel ?: return@LaunchedEffect
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        channelMessagesLoading = true
        try {
            channelMessages = parseChannelMessages(api.getChannelMessages(token, channel.id))
            channelError = null
        } catch (e: Exception) {
            channelError = e.message ?: "Could not load channel posts."
        } finally {
            channelMessagesLoading = false
        }
    }

    LaunchedEffect(selectedChat?.id, account?.id) {
        val chat = selectedChat ?: return@LaunchedEffect
        val token = sessionPrefs.getString("access_token", null) ?: return@LaunchedEffect
        messages = parseMessages(offlineStore.readMessages(chat.id))
        pendingMessages = offlineStore.pendingForChat(chat.id)
        try {
            val fresh = api.getMessages(token, chat.id)
            offlineStore.cacheMessages(chat.id, fresh)
            messages = parseMessages(fresh)
            chatError = null
        } catch (_: Exception) {
            chatError = "Offline mode: showing messages saved on this device."
        }
    }

    LaunchedEffect(account?.id) {
        if (account == null) return@LaunchedEffect
        // Register the current FCM token on every signed-in session restore.
        // FCM is the wake-up path when Android has reclaimed the app process;
        // the foreground Socket.IO service below is only an additional live-sync path.
        NativeFcmRegistration.sync(context.applicationContext)
        FlopramCallManager.initialize(context)
        FlopramNotificationService.start(context, forceReconnect = true)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    LaunchedEffect(openChatRequest, chats) {
        val request = openChatRequest ?: return@LaunchedEffect
        selectedChat = chats.firstOrNull { it.id == request.chatId }
            ?: NativeChat(
                id = request.chatId,
                title = request.title.ifBlank { "Conversation" },
                preview = ""
            )
        chatError = null
        AppNavigation.openChat.value = null
    }

    DisposableEffect(selectedChat?.id) {
        val chatId = selectedChat?.id
        AppVisibility.activeChatId = chatId
        if (chatId != null) {
            FlopramNotifications.cancelChat(context, chatId)
            FlopramNotificationService.markRead(chatId)
        }
        onDispose {
            if (AppVisibility.activeChatId == chatId) AppVisibility.activeChatId = null
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.typing.collect { payload ->
            val chatId = payload.optString("chatId")
            if (chatId.isBlank()) return@collect
            if (payload.optString("event") == "stop") {
                typingByChat = typingByChat - chatId
                typingEpochByChat = typingEpochByChat - chatId
            } else {
                val username = payload.optString("username").ifBlank { "Someone" }
                val recording = payload.optBoolean("isRecording")
                val epoch = (typingEpochByChat[chatId] ?: 0) + 1
                typingEpochByChat = typingEpochByChat + (chatId to epoch)
                typingByChat = typingByChat + (chatId to (username to recording))
                // A lost socket "stop" event must not leave a stale typing label.
                // Recording heartbeats get a longer grace period than keystrokes.
                scope.launch {
                    delay(if (recording) 15_000L else 8_000L)
                    if (typingEpochByChat[chatId] == epoch) {
                        typingByChat = typingByChat - chatId
                        typingEpochByChat = typingEpochByChat - chatId
                    }
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.presence.collect { payload ->
            val userId = payload.optString("userId")
            if (userId.isBlank()) return@collect
            val online = payload.optBoolean("online")
            val lastSeen = if (online) null else java.time.Instant.now().toString()
            contacts = contacts.map { contact ->
                if (contact.id == userId) contact.copy(online = online, lastSeen = lastSeen ?: contact.lastSeen) else contact
            }
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.delivered.collect { payload ->
            val messageId = payload.optString("messageId")
            if (messageId.isNotBlank()) {
                messages = messages.map { message ->
                    if (message.id == messageId) message.copy(delivered = true) else message
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.messageReads.collect { payload ->
            val userId = payload.optString("userId")
            val ids = payload.optJSONArray("messageIds") ?: JSONArray()
            val readIds = buildSet { for (index in 0 until ids.length()) add(ids.optString(index)) }
            if (userId.isNotBlank() && readIds.isNotEmpty()) {
                messages = messages.map { message ->
                    if (message.id in readIds) message.copy(readBy = (message.readBy + userId).distinct()) else message
                }

            }
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.chatChanges.collect { payload ->
            val chatId = payload.optString("chatId")
            if (chatId.isBlank() || selectedChat?.id != chatId) return@collect
            val token = sessionPrefs.getString("access_token", null) ?: return@collect
            runCatching { api.getMessages(token, chatId) }.onSuccess { fresh ->
                if (selectedChat?.id == chatId) {
                    offlineStore.cacheMessages(chatId, fresh)
                    messages = parseMessages(fresh)
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        AppEvents.messages.collect { payload ->
            val chatId = payload.optString("chatId")
            if (chatId.isBlank()) return@collect
            val message = payload.optJSONObject("message") ?: return@collect
            val text = message.optString("text").ifBlank { "[Attachment]" }
            val senderName = message.optJSONObject("sender")
                ?.optString("username")
                .orEmpty()
                .ifBlank { "Flopram user" }
            val createdAt = message.optString("createdAt")
            val isActive = selectedChat?.id == chatId

            if (isActive) {
                // The conversation is on screen, so this is the read moment.
                // The socket receipt updates the sender's ticks immediately.
                FlopramNotificationService.markRead(chatId)
                // Revalidate from the API after the socket event so the full
                // message model (receipts, media, replies and reactions) arrives
                // without a manual refresh. The cached list stays visible meanwhile.
                val token = sessionPrefs.getString("access_token", null)
                if (token != null) {
                    scope.launch {
                        runCatching { api.getMessages(token, chatId) }.onSuccess { fresh ->
                            if (selectedChat?.id == chatId) {
                                offlineStore.cacheMessages(chatId, fresh)
                                messages = parseMessages(fresh)
                                chatError = null
                            }
                        }
                    }
                }
            }

            if (chats.any { it.id == chatId }) {
                chats = chats.map { chat ->
                    if (chat.id != chatId) {
                        chat
                    } else {
                        chat.copy(
                            preview = text,
                            updatedAt = createdAt,
                            unreadCount = if (isActive) 0 else chat.unreadCount + 1
                        )
                    }
                }.sortedByDescending { it.updatedAt }
            } else {
                val token = sessionPrefs.getString("access_token", null)
                if (token != null) {
                    runCatching { api.getChats(token) }.onSuccess { fresh ->
                        offlineStore.cacheChats(fresh)
                        chats = parseChats(fresh, account?.id.orEmpty())
                    }
                }
            }
        }
    }

    MaterialTheme(colorScheme = darkColorScheme(
        primary = Blue, secondary = Cyan, background = Navy, surface = Panel,
        surfaceVariant = Color(0xFF0A0F1C),
        onPrimary = Color.White, onSecondary = Color(0xFF031018),
        onBackground = FlopramPalette.textPrimary, onSurface = FlopramPalette.textPrimary,
        outline = Color(0x14FFFFFF)
    ), typography = FlopramTypography) {
        Box(
            Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF081020), Navy, Color(0xFF02050B))))
        ) {
            if (account != null && account!!.appLockEnabled && !appLockUnlocked) {
                Column(
                    Modifier.fillMaxSize()
                        .background(Brush.verticalGradient(listOf(Color(0xFF0B1427), Navy, Color(0xFF03050A))))
                        .padding(horizontal = 28.dp, vertical = 36.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    Text("Flopram", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(10.dp))
                    Text("App locked", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Text("Enter your six-digit PIN to continue.", color = Muted, fontSize = 13.sp)
                    Spacer(Modifier.height(24.dp))
                    OutlinedTextField(
                        value = appLockPin,
                        onValueChange = { appLockPin = it.filter(Char::isDigit).take(6); appLockError = null },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("App-lock PIN") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        visualTransformation = PasswordVisualTransformation()
                    )
                    appLockError?.let {
                        Text(it, color = Color(0xFFFF9C9C), fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp))
                    }
                    Spacer(Modifier.height(16.dp))
                    Button(
                        enabled = !appLockBusy && appLockPin.length == 6,
                        onClick = {
                            val submittedPin = appLockPin
                            val currentEmail = account!!.email
                            scope.launch {
                                appLockBusy = true
                                appLockError = null
                                try {
                                    api.verifyAppLock(currentEmail, submittedPin)
                                    appLockUnlocked = true
                                    appLockPin = ""
                                } catch (e: Exception) {
                                    appLockPin = ""
                                    appLockError = e.message ?: "The app-lock PIN was not accepted."
                                } finally {
                                    appLockBusy = false
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        if (appLockBusy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                        else Text("Unlock Flopram")
                    }
                    Text(
                        "PIN verification is protected by the Flopram server's attempt limits.",
                        color = Muted,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(top = 14.dp)
                    )
                }
            } else if (account != null) {
                FlopramMainShell(
                    account = account!!,
                    chats = chats,
                    selectedChat = selectedChat,
                    callHistory = callHistory,
                    catalogueProducts = catalogueProducts,
                    catalogueLoading = catalogueLoading,
                    contacts = contacts,
                    callsLoadError = callsLoadError,
                    messages = messages,
                    pendingMessages = pendingMessages,
                    messageDraft = messageDraft,
                    busy = busy,
                    chatError = chatError,
                    statusGroups = statusGroups,
                    statusesLoading = statusesLoading,
                    statusesError = statusesError,
                    myChannels = myChannels,
                    discoverChannels = discoverChannels,
                    channelsLoading = channelsLoading,
                    channelsError = channelsError,
                    selectedChannel = selectedChannel,
                    channelMessages = channelMessages,
                    channelMessagesLoading = channelMessagesLoading,
                    channelDraft = channelDraft,
                    channelError = channelError,
                    typingLabel = typingByChat[selectedChat?.id]?.let { (username, recording) ->
                        if (recording) "$username is recording a voice note…" else "$username is typing…"
                    },
                    onRecordingState = { recording ->
                        selectedChat?.let { chat ->
                            FlopramNotificationService.updateTyping(chat.id, account?.username.orEmpty(), recording, recording)
                        }
                    },
                    onMessageDraft = { value ->
                        messageDraft = value
                        selectedChat?.let { chat ->
                            if (value.isBlank()) {
                                FlopramNotificationService.updateTyping(chat.id, account?.username.orEmpty(), false)
                            } else {
                                FlopramNotificationService.updateTyping(chat.id, account?.username.orEmpty(), true)
                                typingRevision += 1
                                val currentRevision = typingRevision
                                scope.launch {
                                    delay(1800)
                                    if (typingRevision == currentRevision && selectedChat?.id == chat.id && messageDraft.isNotBlank()) {
                                        FlopramNotificationService.updateTyping(chat.id, account?.username.orEmpty(), false)
                                    }
                                }
                            }
                        }
                    },
                    onBackFromChat = { selectedChat = null; chatError = null },
                    onSendMessage = { replyToId ->
                        val currentChat = selectedChat
                        val textToSend = messageDraft.trim()
                        val token = sessionPrefs.getString("access_token", null)
                        if (currentChat != null && textToSend.isNotBlank()) {
                            FlopramNotificationService.updateTyping(currentChat.id, account?.username.orEmpty(), false)
                            // Optimistic local echo: show the bubble and clear the
                            // composer immediately; network delivery runs separately.
                            val localId = "local-${System.nanoTime()}"
                            val optimistic = NativeMessage(
                                id = localId,
                                text = textToSend,
                                sender = account?.username?.ifBlank { "You" } ?: "You",
                                time = android.text.format.DateFormat.format("HH:mm", System.currentTimeMillis()).toString(),
                                senderId = account?.id,
                                replyToId = replyToId,
                                chatId = currentChat.id
                            )
                            messageDraft = ""
                            chatError = null
                            if (!isDeviceOnline(context)) {
                                offlineStore.queueMessage(currentChat.id, textToSend)
                                pendingMessages = offlineStore.pendingForChat(currentChat.id)
                                chatError = "Saved on this device. Waiting for a connection."
                            } else if (token.isNullOrBlank()) {
                                messageDraft = textToSend
                                chatError = "Your Flopram session expired. Sign in again before sending."
                            } else {
                                messages = messages + optimistic
                                scope.launch {
                                    val serverMessage = try {
                                        parseMessages(JSONArray().put(api.sendMessage(token, currentChat.id, textToSend, replyToId))).firstOrNull()
                                    } catch (e: Exception) {
                                        if (selectedChat?.id == currentChat.id) {
                                            chatError = e.message ?: "Delivery is unconfirmed. Check your connection before retrying."
                                        }
                                        return@launch
                                    }
                                    if (selectedChat?.id == currentChat.id && serverMessage != null) {
                                        messages = messages.map { if (it.id == localId) serverMessage else it }
                                    }
                                    runCatching { api.getMessages(token, currentChat.id) }
                                        .onSuccess { fresh ->
                                            offlineStore.cacheMessages(currentChat.id, fresh)
                                            val confirmed = parseMessages(fresh)
                                            if (selectedChat?.id == currentChat.id) {
                                                // The POST response is authoritative even if the
                                                // immediate GET races the database/socket fan-out.
                                                messages = if (serverMessage != null && confirmed.none { it.id == serverMessage.id }) {
                                                    messages
                                                } else confirmed
                                                chatError = null
                                            }
                                        }
                                        .onFailure {
                                            if (selectedChat?.id == currentChat.id) {
                                                chatError = "Message sent. Waiting for conversation sync."
                                            }
                                        }
                                }
                            }
                        }
                    },
                    onReloadMessages = {
                        val currentChat = selectedChat
                        val token = sessionPrefs.getString("access_token", null)
                        if (currentChat != null && token != null) {
                            scope.launch {
                                try {
                                    val fresh = api.getMessages(token, currentChat.id)
                                    offlineStore.cacheMessages(currentChat.id, fresh)
                                    messages = parseMessages(fresh)
                                    chatError = null
                                } catch (e: Exception) {
                                    chatError = e.message ?: "Messages could not be refreshed."
                                }
                            }
                        }
                    },
                    onSendAttachment = { uri ->
                        val currentChat = selectedChat
                        val token = sessionPrefs.getString("access_token", null)
                        if (currentChat != null && token != null) {
                            busy = true
                            scope.launch {
                                try {
                                    api.sendAttachmentUri(token, currentChat.id, context, uri)
                                    val fresh = api.getMessages(token, currentChat.id)
                                    offlineStore.cacheMessages(currentChat.id, fresh)
                                    messages = parseMessages(fresh)
                                    chatError = null
                                } catch (e: Exception) { chatError = e.message ?: "Media could not be shared." }
                                finally { busy = false }
                            }
                        }
                    },
                    onSendVoiceNote = { file, duration ->
                        val currentChat = selectedChat
                        val token = sessionPrefs.getString("access_token", null)
                        if (currentChat != null && token != null) {
                            busy = true
                            scope.launch {
                                try {
                                    api.sendAttachmentFile(token, currentChat.id, file, "audio/mp4", duration)
                                    val fresh = api.getMessages(token, currentChat.id)
                                    offlineStore.cacheMessages(currentChat.id, fresh)
                                    messages = parseMessages(fresh)
                                    chatError = null
                                } catch (e: Exception) { chatError = e.message ?: "Voice note could not be sent." }
                                finally { busy = false; file.delete() }
                            }
                        } else file.delete()
                    },
                    onRetryPending = {
                        val currentChat = selectedChat
                        val token = sessionPrefs.getString("access_token", null)
                        if (currentChat != null && token != null && pendingMessages.isNotEmpty()) {
                            scope.launch {
                                busy = true
                                try {
                                    pendingMessages.toList().forEach { item ->
                                        api.sendMessage(token, currentChat.id, item.optString("text"))
                                        offlineStore.removePending(item.optString("id"))
                                    }
                                    val fresh = api.getMessages(token, currentChat.id)
                                    offlineStore.cacheMessages(currentChat.id, fresh)
                                    messages = parseMessages(fresh)
                                    pendingMessages = offlineStore.pendingForChat(currentChat.id)
                                    chatError = null
                                } catch (e: Exception) {
                                    chatError = e.message ?: "Some queued messages could not be sent."
                                } finally { busy = false }
                            }
                        }
                    },
                    onOpenChat = { selectedChat = it; chatError = null },
                    onStartCall = { chatId, peerId, peerName, peerAvatar, media ->
                        FlopramCallManager.startCall(
                            context = context,
                            chatId = chatId,
                            peerId = peerId,
                            peerName = peerName,
                            peerAvatar = peerAvatar,
                            media = media
                        )
                    },
                    onRefreshStatuses = {
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            statusesLoading = true
                            try {
                                statusGroups = parseStatusGroups(api.getStatuses(token), account?.id.orEmpty())
                                statusesError = null
                            } catch (e: Exception) {
                                statusesError = e.message ?: "Could not refresh updates."
                            } finally {
                                statusesLoading = false
                            }
                        }
                    },
                    onCreateStatus = { text, background, mediaUris, audience ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            statusesLoading = true
                            try {
                                val uris: List<Uri?> = if (mediaUris.isEmpty()) listOf(null) else mediaUris
                                uris.forEachIndexed { index, uri ->
                                    api.createStatus(
                                        token = token,
                                        context = context,
                                        text = if (index == 0) text else "",
                                        backgroundColor = background,
                                        mediaUri = uri,
                                        audience = audience
                                    )
                                }
                                statusGroups = parseStatusGroups(api.getStatuses(token), account?.id.orEmpty())
                                statusesError = null
                            } catch (e: Exception) {
                                statusesError = e.message ?: "Status could not be shared."
                            } finally {
                                statusesLoading = false
                            }
                        }
                    },
                    onViewStatus = { statusId ->
                        statusGroups = statusGroups.map { group ->
                            val updated = group.statuses.map { item ->
                                if (item.id == statusId) item.copy(viewed = true) else item
                            }
                            group.copy(statuses = updated, allViewed = updated.all { it.viewed })
                        }
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            runCatching { api.markStatusViewed(token, statusId) }
                        }
                    },
                    onLikeStatus = { statusId ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val result = api.likeStatus(token, statusId)
                                val liked = result.optBoolean("liked")
                                val count = result.optInt("count")
                                statusGroups = statusGroups.map { group ->
                                    group.copy(statuses = group.statuses.map { item ->
                                        if (item.id == statusId) {
                                            item.copy(liked = liked, likeCount = count)
                                        } else {
                                            item
                                        }
                                    })
                                }
                                statusesError = null
                            } catch (e: Exception) {
                                statusesError = e.message ?: "Could not update the like."
                            }
                        }
                    },
                    onDeleteStatus = { statusId ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                api.deleteStatus(token, statusId)
                                statusGroups = statusGroups.mapNotNull { group ->
                                    val remaining = group.statuses.filterNot { it.id == statusId }
                                    if (remaining.isEmpty()) {
                                        null
                                    } else {
                                        group.copy(statuses = remaining, allViewed = remaining.all { it.viewed })
                                    }
                                }
                                statusesError = null
                            } catch (e: Exception) {
                                statusesError = e.message ?: "Status could not be deleted."
                            }
                        }
                    },
                    groupStatusGroups = groupStatusGroups,
                    groupStatusesLoading = groupStatusesLoading,
                    groupStatusesError = groupStatusesError,
                    onRefreshGroupStatuses = { groupStatusRefresh += 1 },
                    onViewGroupStatus = { statusId ->
                        groupStatusGroups = groupStatusGroups.map { group ->
                            val updated = group.statuses.map { item ->
                                if (item.id == statusId) item.copy(viewed = true) else item
                            }
                            group.copy(statuses = updated)
                        }
                        scope.launch {
                            runCatching { StatusPhase4Api.markGroupStatusViewed(context, statusId) }
                        }
                    },
                    onLikeGroupStatus = { statusId ->
                        if (statusId !in groupLikeBusyIds) {
                            groupLikeBusyIds = groupLikeBusyIds + statusId
                            scope.launch {
                                try {
                                    val result = StatusPhase4Api.toggleGroupStatusLike(context, statusId)
                                    val liked = result.optBoolean("liked")
                                    val count = result.optInt("count")
                                    groupStatusGroups = groupStatusGroups.map { group ->
                                        group.copy(statuses = group.statuses.map { item ->
                                            if (item.id == statusId) item.copy(liked = liked, likeCount = count) else item
                                        })
                                    }
                                    groupStatusesError = null
                                } catch (e: Exception) {
                                    groupStatusesError = e.message ?: "The update like could not be saved."
                                } finally {
                                    groupLikeBusyIds = groupLikeBusyIds - statusId
                                }
                            }
                        }
                    },
                    groupLikeBusyIds = groupLikeBusyIds,
                    onMuteStatusUser = { userId ->
                        scope.launch {
                            try {
                                StatusPhase4Api.muteStatusUser(context, userId)
                                groupStatusGroups = groupStatusGroups.map { group ->
                                    if (group.userId == userId) group.copy(muted = true) else group
                                }
                                groupStatusesError = null
                            } catch (e: Exception) {
                                groupStatusesError = e.message ?: "This person could not be muted."
                            }
                        }
                    },
                    onUnmuteStatusUser = { userId ->
                        scope.launch {
                            try {
                                StatusPhase4Api.unmuteStatusUser(context, userId)
                                groupStatusGroups = groupStatusGroups.map { group ->
                                    if (group.userId == userId) group.copy(muted = false) else group
                                }
                                groupStatusesError = null
                            } catch (e: Exception) {
                                groupStatusesError = e.message ?: "This person could not be unmuted."
                            }
                        }
                    },
                    onDeleteGroupStatus = { statusId ->
                        scope.launch {
                            try {
                                StatusExtrasApi.deleteGroupStatus(context, statusId)
                                groupStatusGroups = groupStatusGroups.mapNotNull { group ->
                                    val remaining = group.statuses.filterNot { it.id == statusId }
                                    val latest = remaining.firstOrNull()
                                    if (latest == null) {
                                        null
                                    } else {
                                        group.copy(
                                            statuses = remaining,
                                            userId = latest.authorId,
                                            username = latest.authorName,
                                            avatar = latest.authorAvatar
                                        )
                                    }
                                }
                                groupStatusesError = null
                            } catch (e: Exception) {
                                groupStatusesError = e.message ?: "Group status could not be deleted."
                            }
                        }
                    },
                    onReplyToStatus = { userId, statusId, text ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val chatId = api.createDirectChat(token, userId)
                                api.sendMessage(token, chatId, text, quotedStatusId = statusId)
                                val freshChats = api.getChats(token)
                                offlineStore.cacheChats(freshChats)
                                chats = parseChats(freshChats, account?.id.orEmpty())
                                Toast.makeText(context, "Status reply sent", Toast.LENGTH_SHORT).show()
                            } catch (e: Exception) {
                                Toast.makeText(context, e.message ?: "Your status reply could not be sent.", Toast.LENGTH_LONG).show()
                            }
                        }
                    },
                    onOpenChannel = { channel ->
                        selectedChannel = channel
                        channelMessages = emptyList()
                        channelDraft = ""
                        channelError = null
                    },
                    onCloseChannel = { selectedChannel = null; channelError = null },
                    onChannelDraft = { channelDraft = it },
                    onSendChannelMessage = {
                        val channel = selectedChannel
                        val text = channelDraft.trim()
                        val token = sessionPrefs.getString("access_token", null)
                        if (channel != null && text.isNotBlank() && token != null) {
                            scope.launch {
                                channelMessagesLoading = true
                                try {
                                    api.sendChannelMessage(token, channel.id, text)
                                    channelMessages = parseChannelMessages(api.getChannelMessages(token, channel.id))
                                    channelDraft = ""
                                    channelError = null
                                } catch (e: Exception) {
                                    channelError = e.message ?: "Post could not be sent."
                                } finally {
                                    channelMessagesLoading = false
                                }
                            }
                        }
                    },
                    onToggleChannelFollow = { channel ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                if (channel.isFollowing) {
                                    api.unfollowChannel(token, channel.id)
                                } else {
                                    api.followChannel(token, channel.id)
                                }
                                myChannels = parseChannels(api.getMyChannels(token), account?.id.orEmpty())
                                discoverChannels = parseChannels(api.discoverChannels(token, ""), account?.id.orEmpty())
                                selectedChannel = selectedChannel?.let { current ->
                                    if (current.id == channel.id) {
                                        current.copy(isFollowing = !channel.isFollowing)
                                    } else {
                                        current
                                    }
                                }
                                channelsError = null
                            } catch (e: Exception) {
                                channelsError = e.message ?: "Could not update the channel."
                            }
                        }
                    },
                    onRefreshChannels = {
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            channelsLoading = true
                            try {
                                myChannels = parseChannels(api.getMyChannels(token), account?.id.orEmpty())
                                discoverChannels = parseChannels(api.discoverChannels(token, ""), account?.id.orEmpty())
                                channelsError = null
                            } catch (e: Exception) {
                                channelsError = e.message ?: "Could not refresh channels."
                            } finally {
                                channelsLoading = false
                            }
                        }
                    },
                    onRefreshChats = {
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null)
                            if (token != null) try {
                                val fresh = api.getChats(token)
                                offlineStore.cacheChats(fresh)
                                chats = parseChats(fresh, account?.id.orEmpty())
                                chatError = null
                            } catch (_: Exception) {
                                chatError = "Could not refresh. Saved chats remain available."
                            }
                        }
                    },
                    onUpdatePrivacy = { payload ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val updated = api.updatePrivacy(token, payload)
                                account = updated
                                saveCachedAccount(sessionPrefs, updated)
                                chatError = null
                            } catch (e: Exception) {
                                chatError = e.message ?: "Privacy settings could not be saved."
                            }
                        }
                    },
                    onSettingsAction = { action, payload ->
                        val token = sessionPrefs.getString("access_token", null)
                            ?: throw IllegalStateException("Your Flopram session has expired. Sign in again.")
                        val result = when (action) {
                            "profile" -> {
                                api.updatePrivacy(token, payload)
                                JSONObject().put("success", true)
                            }
                            "chat-mute" -> api.performChatListAction(token, payload.optString("chatId"), "mute", payload.optBoolean("enabled"))
                            "chat-archive" -> api.performChatListAction(token, payload.optString("chatId"), "archive", payload.optBoolean("enabled"))
                            "chat-clear" -> api.performChatListAction(token, payload.optString("chatId"), "clear")
                            "chat-delete" -> api.performChatListAction(token, payload.optString("chatId"), "delete")
                            "chat-read" -> api.performChatListAction(token, payload.optString("chatId"), "read")
                            "chat-users" -> JSONObject().put("users", api.getUsers(token))
                            "sync-contacts" -> JSONObject().put(
                                "users",
                                api.syncContacts(
                                    token,
                                    payload.optJSONArray("phones") ?: JSONArray(),
                                    payload.optJSONArray("emails") ?: JSONArray()
                                )
                            )
                            "saved-messages" -> JSONObject().put(
                                "messages",
                                api.getStarredMessages(token, account?.id.orEmpty())
                            )
                            "chat-media" -> JSONObject().put(
                                "media",
                                api.getChatMedia(token, payload.optString("chatId"))
                            )
                            "orders" -> JSONObject().put("orders", api.getOrders(token))
                            "payments" -> JSONObject().put(
                                "balance",
                                api.getPaymentBalance(token)
                            ).put("items", api.getPayments(token))
                            "order-detail" -> JSONObject().put(
                                "order",
                                api.getOrder(token, payload.optString("id"))
                            )
                            "order-cancel" -> JSONObject().put(
                                "order",
                                api.cancelOrder(token, payload.optString("id"))
                            )
                            "folders" -> JSONObject().put("folders", api.getFolders(token))
                            "folder-create" -> JSONObject().put(
                                "folder",
                                api.createFolder(
                                    token,
                                    payload.optString("name"),
                                    payload.optString("emoji"),
                                    payload.optJSONArray("chatIds")?.let { array ->
                                        buildList { for (i in 0 until array.length()) add(array.optString(i)) }
                                    }.orEmpty()
                                )
                            )
                            "folder-update" -> JSONObject().put(
                                "folder",
                                api.updateFolder(
                                    token,
                                    payload.optString("id"),
                                    payload.optString("name"),
                                    payload.optString("emoji"),
                                    payload.optJSONArray("chatIds")?.let { array ->
                                        buildList { for (i in 0 until array.length()) add(array.optString(i)) }
                                    }.orEmpty()
                                )
                            )
                            "folder-delete" -> api.deleteFolder(token, payload.optString("id"))
                            "business-search" -> JSONObject().put("businesses", api.searchBusinesses(token, payload.optString("query"), payload.optString("category")))
                            "business-categories" -> JSONObject().put("categories", api.getBusinessCategories(token))
                            "user-personal-channel" -> JSONObject().put("channel", api.getUserPersonalChannel(token, payload.optString("userId")))
                            "security-notifications" -> api.setSecurityNotifications(
                                token,
                                payload.optBoolean("enabled")
                            )
                            "two-factor" -> api.setTwoFactor(
                                token,
                                payload.optBoolean("enabled"),
                                payload.optString("pin"),
                                payload.optString("recoveryEmail")
                            )
                            "change-number" -> api.changeNumber(
                                token,
                                payload.optString("phone")
                            )
                            "app-lock" -> api.setAppLock(
                                token,
                                payload.optBoolean("enabled"),
                                payload.optString("pin")
                            )
                            "request-info" -> api.requestAccountInfo(token)
                            "linked-devices" -> JSONObject().put("devices", api.getLinkedDevices(token))
                            "revoke-device" -> api.revokeLinkedDevice(token, payload.optString("id"))
                            "link-device-approve" -> api.approveDeviceLink(token, payload.optString("code"))
                            "link-device-deny" -> api.denyDeviceLink(token, payload.optString("code"))
                            "users" -> JSONObject().put("users", api.getUsers(token))
                            "storage" -> api.getStorage(token)
                            "subscription" -> api.getSubscription(token)
                            "subscription-set" -> api.setSubscription(token, payload.optString("tier"))
                            "ghost-create" -> api.createGhostRoom(
                                token,
                                payload.optString("name", "My Ghost Room"),
                                payload.optInt("expiryMinutes", 60)
                            )
                            "ghost-join" -> api.joinGhostRoom(
                                token,
                                payload.optString("roomId"),
                                payload.optString("code")
                            )
                            "ghost-messages" -> api.getGhostMessages(token, payload.optString("roomId"))
                            "ghost-send" -> api.sendGhostMessage(
                                token,
                                payload.optString("roomId"),
                                payload.optString("text")
                            )
                            "ghost-reveal" -> api.revealGhostRoom(token, payload.optString("roomId"))
                            "communities-list" -> api.getCommunities(token)
                            "community-detail" -> api.getCommunity(token, payload.optString("id"))
                            "community-create" -> api.createCommunity(
                                token,
                                payload.optString("name"),
                                payload.optString("description")
                            )
                            "community-join" -> api.joinCommunity(token, payload.optString("id"))
                            "community-leave" -> api.leaveCommunity(token, payload.optString("id"))
                            "community-delete" -> api.deleteCommunity(
                                token,
                                payload.optString("id")
                            ).let { JSONObject().put("ok", true) }
                            "community-member-add" -> api.addCommunityMembers(
                                token,
                                payload.optString("id"),
                                payload.optJSONArray("userIds")?.let { array ->
                                    buildList {
                                        for (i in 0 until array.length()) {
                                            val value = array.optString(i)
                                            if (value.isNotBlank()) add(value)
                                        }
                                    }
                                }.orEmpty()
                            )
                            "community-group-add" -> api.addCommunityGroup(
                                token,
                                payload.optString("id"),
                                payload.optString("chatId")
                            )
                            "community-group-remove" -> api.removeCommunityGroup(
                                token,
                                payload.optString("id"),
                                payload.optString("chatId")
                            ).let { JSONObject().put("ok", true) }
                            "community-member-remove" -> api.removeCommunityMember(
                                token,
                                payload.optString("id"),
                                payload.optString("userId")
                            ).let { JSONObject().put("ok", true) }
                            "community-announcement-grant" -> api.grantAnnouncementRights(
                                token,
                                payload.optString("id"),
                                payload.optString("userId")
                            )
                            "community-announcement-revoke" -> api.revokeAnnouncementRights(
                                token,
                                payload.optString("id"),
                                payload.optString("userId")
                            )
                            "ai-analyze" -> api.analyzeAi(
                                token,
                                payload.optString("message"),
                                payload.optString("context")
                            )
                            "ai-suggest" -> api.suggestAi(
                                token,
                                payload.optJSONArray("messages") ?: JSONArray()
                            )
                            "ai-translate" -> api.translateAi(
                                token,
                                payload.optString("message"),
                                payload.optString("targetLanguage")
                            )
                            "business-profile" -> api.getBusinessProfile(token, payload.optString("userId"))
                            "business-profile-own" -> api.getOwnBusinessProfile(token)
                            "business-profile-save" -> api.saveBusinessProfile(token, payload).let { JSONObject().put("ok", true) }
                            "catalog" -> api.getCatalog(token, payload.optString("userId"))
                            "invite-code" -> api.getInviteCode(token)
                            "activity" -> api.getActivity(token)
                            "feedback" -> api.submitFeedback(token, payload.optString("message"))
                            "delete-account" -> api.deleteAccount(token)
                            "blocked-users" -> api.updatePrivacy(
                                token,
                                JSONObject().put("blockedUsers", payload.optString("blockedUsers", "[]"))
                            ).let { JSONObject().put("success", true) }
                            else -> throw IllegalArgumentException("Unsupported account setting.")
                        }
                        if (action in setOf("profile", "security-notifications", "two-factor", "change-number", "app-lock", "blocked-users")) {
                            val refreshed = api.profile(token)
                            account = refreshed
                            // Enabling/disabling from Settings should leave this
                            // already-authenticated foreground session usable;
                            // the next background transition enforces the lock.
                            if (action == "app-lock") appLockUnlocked = true
                            saveCachedAccount(sessionPrefs, refreshed)
                        }
                        result
                    },
                    onOpenBusinessChat = { userId, username, avatar ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val chatId = api.createDirectChat(token, userId)
                                val fresh = api.getChats(token)
                                offlineStore.cacheChats(fresh)
                                chats = parseChats(fresh, account?.id.orEmpty())
                                selectedChat = chats.firstOrNull { it.id == chatId } ?: NativeChat(
                                    id = chatId, title = username, preview = "", avatar = avatar, peerId = userId
                                )
                                chatError = null
                            } catch (e: Exception) { chatError = e.message ?: "Could not open a business conversation." }
                        }
                    },
                    onUploadAvatar = { uri ->
                        val token = sessionPrefs.getString("access_token", null)
                            ?: throw IllegalStateException("Your Flopram session has expired. Sign in again.")
                        api.uploadAvatar(token, context, uri)
                        val refreshed = api.profile(token)
                        account = refreshed
                        saveCachedAccount(sessionPrefs, refreshed)
                    },
                    onSaveChannel = { channelId, name, description, avatar ->
                        val token = sessionPrefs.getString("access_token", null)
                            ?: throw IllegalStateException("Your Flopram session has expired. Sign in again.")
                        val saved = api.saveChannel(token, context, channelId, name, description, avatar)
                        myChannels = parseChannels(api.getMyChannels(token), account?.id.orEmpty())
                        discoverChannels = parseChannels(api.discoverChannels(token, ""), account?.id.orEmpty())
                        if (channelId != null) {
                            selectedChannel = selectedChannel?.let { current ->
                                if (current.id == channelId) {
                                    current.copy(
                                        name = saved.optString("name", current.name),
                                        description = saved.optString("description")
                                            .takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                                        avatar = saved.optString("avatar")
                                            .takeIf { it.isNotBlank() && it != "null" }
                                    )
                                } else {
                                    current
                                }
                            }
                        }
                        channelsError = null
                    },
                    onDeleteChannel = { channelId ->
                        val token = sessionPrefs.getString("access_token", null)
                            ?: throw IllegalStateException("Your Flopram session has expired. Sign in again.")
                        api.deleteChannel(token, channelId)
                        myChannels = parseChannels(api.getMyChannels(token), account?.id.orEmpty())
                        discoverChannels = parseChannels(api.discoverChannels(token, ""), account?.id.orEmpty())
                        if (selectedChannel?.id == channelId) {
                            selectedChannel = null
                            channelMessages = emptyList()
                        }
                        channelsError = null
                    },
                    onSendChannelAttachment = { channel, uri, text ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            channelMessagesLoading = true
                            try {
                                api.sendChannelAttachment(token, channel.id, context, uri, text)
                                channelMessages = parseChannelMessages(api.getChannelMessages(token, channel.id))
                                channelError = null
                            } catch (e: Exception) {
                                channelError = e.message ?: "The attachment could not be posted."
                            } finally {
                                channelMessagesLoading = false
                            }
                        }
                    },
                    onUpdateCommunity = { communityId, name, description, avatar ->
                        val token = sessionPrefs.getString("access_token", null)
                            ?: throw IllegalStateException("Your Flopram session has expired. Sign in again.")
                        api.updateCommunity(token, context, communityId, name, description, avatar)
                    },
                    onStartDirectChat = { userId, username, avatar ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val chatId = api.createDirectChat(token, userId)
                                val fresh = api.getChats(token)
                                offlineStore.cacheChats(fresh)
                                chats = parseChats(fresh, account?.id.orEmpty())
                                selectedChat = chats.firstOrNull { it.id == chatId } ?: NativeChat(
                                    id = chatId, title = username, preview = "", avatar = avatar, peerId = userId
                                )
                                chatError = null
                            } catch (e: Exception) {
                                chatError = e.message ?: "Could not start this conversation."
                            }
                        }
                    },
                    onCreateGroupChat = { name, userIds ->
                        scope.launch {
                            val token = sessionPrefs.getString("access_token", null) ?: return@launch
                            try {
                                val chatId = api.createGroupChat(token, name, userIds)
                                val fresh = api.getChats(token)
                                offlineStore.cacheChats(fresh)
                                chats = parseChats(fresh, account?.id.orEmpty())
                                selectedChat = chats.firstOrNull { it.id == chatId } ?: NativeChat(
                                    id = chatId, title = name, preview = "", isGroup = true
                                )
                                chatError = null
                            } catch (e: Exception) {
                                chatError = e.message ?: "Could not create this group."
                            }
                        }
                    },
                    onSignOut = {
                        FlopramCallManager.shutdown()
                        FlopramNotificationService.stop(context)
                        FlopramNotifications.cancelMessageNotifications(context)
                        FlopramNotifications.cancelActiveCall(context)
                        sessionPrefs.edit().clear().apply()
                        offlineStore.clearAll()
                        account = null
                        selectedChat = null
                        chats = emptyList()
                        messages = emptyList()
                        pendingMessages = emptyList()
                        statusGroups = emptyList()
                        statusesError = null
                        myChannels = emptyList()
                        discoverChannels = emptyList()
                        selectedChannel = null
                        channelMessages = emptyList()
                        channelError = null
                        page = "welcome"
                        password = ""
                        email = ""
                    }
                )
            } else if (!sessionRestoreComplete) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        BrandMark()
                        Spacer(Modifier.height(16.dp))
                        CircularProgressIndicator(color = Cyan)
                        Spacer(Modifier.height(12.dp))
                        Text("Restoring your Flopram session…", color = Muted, fontSize = 14.sp)
                    }
                }
            } else {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 36.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center
                ) {
                    BrandMark()
                    Spacer(Modifier.height(18.dp))
                    Text("FLOPRAM", fontSize = 29.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 3.sp, color = Color.White)
                    Text("Chat that respects you.", color = Cyan, fontSize = 14.sp)
                    Spacer(Modifier.height(28.dp))
                    when (page) {
                        "welcome" -> {
                            // 4.4.5 — one tagline only ("Chat that respects you.",
                            // the live web hero). The competing second tagline
                            // "Everything starts with a connection." was dropped
                            // outright, not kept as supporting copy.
                            Text("A native messaging experience, designed around people, communities and business.", color = Muted, textAlign = TextAlign.Center)
                            Spacer(Modifier.height(28.dp))
                            FlopramPrimaryButton("Log in", onClick = { page = "login"; error = null }, modifier = Modifier.fillMaxWidth())
                            Spacer(Modifier.height(12.dp))
                            FlopramSecondaryButton("Create an account", onClick = { page = "register"; registerStep = 1; error = null; usernameError = null; emailError = null; passwordError = null; birthdayError = null; businessError = null; authBlocker = null }, modifier = Modifier.fillMaxWidth())
                            Spacer(Modifier.height(10.dp))
                            TextButton(onClick = { page = "link"; pairGeneration += 1; pairError = null }) {
                                Text("Link an existing device", color = Cyan)
                            }
                            Spacer(Modifier.height(28.dp))
                            WelcomeFeatureSection()
                            Spacer(Modifier.height(16.dp))
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Filled.Shield, contentDescription = null, tint = Cyan, modifier = Modifier.size(14.dp))
                                Text("Private by design — no phone number required.", color = Muted, fontSize = 12.sp, textAlign = TextAlign.Center)
                            }
                            Spacer(Modifier.height(6.dp))
                            Text("Flopram 4.4.5", color = Muted, fontSize = 11.sp)
                        }
                        "link" -> {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { page = "welcome"; pairError = null }) {
                                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White)
                                }
                                Image(
                                    painter = painterResource(R.drawable.flopram_logo),
                                    contentDescription = "Flopram logo",
                                    modifier = Modifier.size(42.dp).clip(RoundedCornerShape(12.dp))
                                )
                                Spacer(Modifier.width(10.dp))
                                Column {
                                    Text("F L O P R A M", color = Cyan, fontSize = 9.sp, letterSpacing = 1.8.sp)
                                    Text("Link a companion device", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            Spacer(Modifier.height(16.dp))
                            Card(colors = CardDefaults.cardColors(containerColor = Panel.copy(alpha = .94f)), shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.fillMaxWidth().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("Use your primary Flopram device to approve this phone.", color = Muted, fontSize = 13.sp)
                                    Spacer(Modifier.height(18.dp))
                                    if (pairBusy && pairCode.isBlank()) {
                                        CircularProgressIndicator(color = Cyan)
                                        Spacer(Modifier.height(10.dp))
                                        Text("Generating a secure link code…", color = Muted, fontSize = 12.sp)
                                    }
                                    if (pairCode.isNotBlank()) {
                                        Text("ENTER THIS CODE ON YOUR PRIMARY DEVICE", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                                        Spacer(Modifier.height(12.dp))
                                        Text(pairCode, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 3.sp)
                                        Spacer(Modifier.height(8.dp))
                                        Text("On your main Flopram device, open You → Privacy & Security → Linked devices and approve this code.", color = Muted, fontSize = 12.sp)
                                        Spacer(Modifier.height(8.dp))
                                        Text("This code expires after five minutes. Keep this screen open while it waits for approval.", color = Muted, fontSize = 11.sp)
                                        Spacer(Modifier.height(12.dp))
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp, color = Cyan)
                                            Spacer(Modifier.width(8.dp))
                                            Text("Waiting for approval…", color = Cyan, fontSize = 12.sp)
                                        }
                                    }
                                    pairError?.let {
                                        Spacer(Modifier.height(12.dp))
                                        Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp)
                                    }
                                    Spacer(Modifier.height(18.dp))
                                    FlopramSecondaryButton(
                                        text = if (pairCode.isBlank()) "Try again" else "Get a new code",
                                        enabled = !pairBusy,
                                        onClick = { pairGeneration += 1; pairError = null },
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                    TextButton(onClick = { page = "welcome"; pairError = null }) {
                                        Text("Back to welcome", color = Muted)
                                    }
                                }
                            }
                        }
                        "twofactor" -> {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { page = "login"; pendingTwoFactorUserId = ""; error = null }) {
                                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White)
                                }
                                Text("Two-step verification", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.height(12.dp))
                            Text("Enter the PIN you set up for your Flopram account.", color = Muted)
                            Spacer(Modifier.height(18.dp))
                            Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(20.dp)) {
                                    OutlinedTextField(
                                        value = twoFactorPin, onValueChange = { if (it.length <= 12) twoFactorPin = it },
                                        label = { Text("Verification PIN") }, singleLine = true,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                        visualTransformation = PasswordVisualTransformation(),
                                        modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape
                                    )
                                    error?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 13.sp) }
                                    Spacer(Modifier.height(16.dp))
                                    FlopramPrimaryButton(text = "Verify and continue", enabled = !busy, loading = busy, onClick = {
                                            if (twoFactorPin.isBlank()) {
                                                error = "Enter your verification PIN to continue."
                                            } else {
                                                busy = true; error = null
                                                scope.launch {
                                                    try {
                                                        val (token, returned) = api.verifyTwoFactor(pendingTwoFactorUserId, twoFactorPin)
                                                        // 4.4.5 — same root-cause fix as signup:
                                                        // save the session first; the profile
                                                        // refresh is best-effort afterwards.
                                                        sessionPrefs.edit().putString("access_token", token).apply()
                                                        account = returned
                                                        appLockUnlocked = !returned.appLockEnabled
                                                        saveCachedAccount(sessionPrefs, returned)
                                                        runCatching { api.profile(token) }.onSuccess { refreshed ->
                                                            if (refreshed.id.isNotBlank()) { account = refreshed; saveCachedAccount(sessionPrefs, refreshed) }
                                                        }
                                                    } catch (e: Exception) {
                                                        authErrorIsNetwork = e is java.io.IOException
                                                        error = friendlyAuthError(e) ?: (e.message ?: "Verification failed.")
                                                    } finally { busy = false }
                                                }
                                            }
                                    }, modifier = Modifier.fillMaxWidth())
                                }
                            }
                        }
                        "reset-request" -> {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { page = "login"; error = null }) { Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White) }
                                Text("Reset password", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.height(10.dp))
                            Text("We’ll email a one-time reset code if this address belongs to a Flopram account.", color = Muted)
                            Spacer(Modifier.height(18.dp))
                            Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(20.dp)) {
                                    Field("Account email", email, { email = it }, KeyboardType.Email)
                                    error?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 13.sp) }
                                    Spacer(Modifier.height(14.dp))
                                    FlopramPrimaryButton(text = "Send reset code", enabled = !busy, loading = busy, onClick = {
                                        if (!isValidEmail(email)) {
                                            error = "Enter a valid email address to continue."
                                        } else {
                                            busy = true; error = null
                                            scope.launch {
                                                try {
                                                    error = api.requestPasswordReset(email.trim())
                                                    page = "reset-confirm"
                                                } catch (e: Exception) { error = friendlyAuthError(e) ?: (e.message ?: "Could not request reset.") }
                                                finally { busy = false }
                                            }
                                        }
                                    }, modifier = Modifier.fillMaxWidth())
                                }
                            }
                        }
                        "reset-confirm" -> {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { page = "reset-request"; error = null }) { Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White) }
                                Text("Choose a new password", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.height(10.dp))
                            Text("Check your email for the one-time code. It expires after 30 minutes.", color = Muted)
                            Spacer(Modifier.height(18.dp))
                            Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(20.dp)) {
                                    Field("Reset code", resetToken, { resetToken = it }, KeyboardType.Ascii)
                                    Spacer(Modifier.height(12.dp))
                                    OutlinedTextField(value = resetPassword, onValueChange = { resetPassword = it }, label = { Text("New password (8+ characters)") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape)
                                    error?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 13.sp) }
                                    Spacer(Modifier.height(14.dp))
                                    FlopramPrimaryButton(text = "Update password", enabled = !busy, loading = busy, onClick = {
                                        when {
                                            resetToken.isBlank() -> error = "Enter the reset code from your email to continue."
                                            resetPassword.length < 8 -> error = "Choose a new password of at least 8 characters."
                                            else -> {
                                                busy = true; error = null
                                                scope.launch {
                                                    try {
                                                        error = api.confirmPasswordReset(email.trim(), resetToken.trim(), resetPassword)
                                                        password = ""; resetPassword = ""; resetToken = ""; page = "login"
                                                    } catch (e: Exception) { error = friendlyAuthError(e) ?: (e.message ?: "Could not reset password.") }
                                                    finally { busy = false }
                                                }
                                            }
                                        }
                                    }, modifier = Modifier.fillMaxWidth())
                                }
                            }
                        }
                        "login", "register" -> {
                            // 4.4.5 — stepped auth (WhatsApp-style) + the
                            // post-signup root-cause fix. The old single long
                            // form hid the reason its primary button was
                            // disabled (the only client-side checks were
                            // email/password non-blank and username >= 3, with
                            // no message at all) and ran optional post-signup
                            // steps (avatar upload, business profile, profile
                            // refresh) BEFORE saving the session: any failure
                            // there — e.g. the Vercel edge being unreachable —
                            // aborted signup AFTER the server had created the
                            // account, so the user stayed on the form and
                            // retrying said "Email already in use". The
                            // session is now saved the moment authenticate()
                            // returns; avatar/business/profile are best-effort
                            // afterwards and surface as a dismissible notice,
                            // never a blocked signup.
                            val isRegister = page == "register"
                            fun clearFieldErrors() {
                                usernameError = null; emailError = null; passwordError = null
                                birthdayError = null; businessError = null; authBlocker = null
                            }
                            fun validateLoginStep(): Boolean {
                                var ok = true
                                emailError = when {
                                    email.isBlank() -> "Enter your email address to continue.".also { ok = false }
                                    !isValidEmail(email) -> "That email address doesn't look right.".also { ok = false }
                                    else -> null
                                }
                                passwordError = if (password.isBlank()) {
                                    ok = false; "Enter your password to continue."
                                } else null
                                authBlocker = if (ok) null else "Complete the highlighted field to continue."
                                return ok
                            }
                            fun validateAccountStep(): Boolean {
                                var ok = true
                                usernameError = when {
                                    username.trim().length < 3 -> "Choose a username of at least 3 characters.".also { ok = false }
                                    username.trim().length > 30 -> "Usernames are at most 30 characters.".also { ok = false }
                                    else -> null
                                }
                                emailError = when {
                                    email.isBlank() -> "Enter your email address to continue.".also { ok = false }
                                    !isValidEmail(email) -> "That email address doesn't look right.".also { ok = false }
                                    else -> null
                                }
                                passwordError = when {
                                    password.isBlank() -> "Enter a password to continue.".also { ok = false }
                                    password.length < 6 -> "Passwords are at least 6 characters.".also { ok = false }
                                    else -> null
                                }
                                authBlocker = if (ok) null else "Complete the highlighted field to continue."
                                return ok
                            }
                            fun validateProfileStep(): Boolean {
                                if (birthday.isBlank()) { birthdayError = null; authBlocker = null; return true }
                                val parsed = runCatching {
                                    java.time.LocalDate.parse(birthday.trim(), java.time.format.DateTimeFormatter.ISO_LOCAL_DATE)
                                }.getOrNull()
                                if (parsed == null) {
                                    birthdayError = "Use the format YYYY-MM-DD, for example 1998-04-12."
                                    authBlocker = "Fix the birthday to continue — or leave it blank."
                                    return false
                                }
                                val today = java.time.LocalDate.now()
                                if (!parsed.isBefore(today)) {
                                    birthdayError = "Your birthday must be a date in the past."
                                    authBlocker = "Fix the birthday to continue — or leave it blank."
                                    return false
                                }
                                if (java.time.Period.between(parsed, today).years < 13) {
                                    birthdayError = "You must be at least 13 to use Flopram."
                                    authBlocker = "Fix the birthday to continue — or leave it blank."
                                    return false
                                }
                                birthdayError = null; authBlocker = null
                                return true
                            }
                            fun validateBusinessStep(): Boolean {
                                val anyBusiness = businessName.isNotBlank() || businessCategory.isNotBlank() ||
                                    businessAddress.isNotBlank() || businessWebsite.isNotBlank() || businessDescription.isNotBlank()
                                if (!anyBusiness) { businessError = null; authBlocker = null; return true }
                                if (businessName.trim().length < 2) {
                                    businessError = "Add a business name (at least 2 characters) — or clear the business fields to skip this step."
                                    authBlocker = "Complete the business name to continue — or tap Skip."
                                    return false
                                }
                                val site = businessWebsite.trim()
                                if (site.isNotBlank() && !site.startsWith("http://") && !site.startsWith("https://")) {
                                    businessError = "The website must start with https:// — or leave it blank."
                                    authBlocker = "Fix the business website to continue — or tap Skip."
                                    return false
                                }
                                businessError = null; authBlocker = null
                                return true
                            }
                            val submitAuth: () -> Unit = {
                                val valid = if (isRegister) validateBusinessStep() else validateLoginStep()
                                if (valid) {
                                    busy = true; error = null; authErrorIsNetwork = false; authBlocker = null
                                    scope.launch {
                                        try {
                                            val payload = JSONObject().put("email", email.trim()).put("password", password)
                                            if (isRegister) {
                                                payload.put("username", username.trim()).put("phone", phone.trim()).put("country", country.trim())
                                                if (birthday.isNotBlank()) payload.put("dateOfBirth", birthday.trim() + "T00:00:00.000Z")
                                            }
                                            val (token, returned) = api.authenticate(if (isRegister) "register" else "login", payload)
                                            // Session first, optional steps after (see the
                                            // root-cause note at the top of this branch).
                                            sessionPrefs.edit().putString("access_token", token).apply()
                                            account = returned
                                            appLockUnlocked = !returned.appLockEnabled
                                            saveCachedAccount(sessionPrefs, returned)
                                            if (isRegister) {
                                                val warnings = mutableListOf<String>()
                                                if (selectedAvatar != null) {
                                                    runCatching { api.uploadAvatar(token, context, selectedAvatar!!) }
                                                        .onFailure { warnings.add("Your profile photo couldn't be uploaded — you can add it later from your profile.") }
                                                }
                                                if (businessName.isNotBlank()) {
                                                    val business = JSONObject().put("businessName", businessName.trim())
                                                        .put("category", businessCategory.trim()).put("description", businessDescription.trim())
                                                        .put("address", businessAddress.trim()).put("website", businessWebsite.trim())
                                                    runCatching { api.saveBusinessProfile(token, business) }
                                                        .onFailure { warnings.add("Your business profile couldn't be saved — you can add it later from Settings → Business.") }
                                                }
                                                runCatching { api.profile(token) }.onSuccess { refreshed ->
                                                    if (refreshed.id.isNotBlank()) { account = refreshed; saveCachedAccount(sessionPrefs, refreshed) }
                                                }.onFailure { warnings.add("Your account details couldn't be refreshed just now.") }
                                                if (warnings.isNotEmpty()) {
                                                    val notice = warnings.joinToString(" ")
                                                    Log.w("FlopramAuth", "Post-signup optional steps failed: $notice")
                                                    Toast.makeText(context, notice, Toast.LENGTH_LONG).show()
                                                }
                                            } else {
                                                runCatching { api.profile(token) }.onSuccess { refreshed ->
                                                    if (refreshed.id.isNotBlank()) { account = refreshed; saveCachedAccount(sessionPrefs, refreshed) }
                                                }
                                            }
                                        } catch (e: TwoFactorRequired) {
                                            pendingTwoFactorUserId = e.userId
                                            twoFactorPin = ""
                                            page = "twofactor"
                                        } catch (e: Exception) {
                                            authErrorIsNetwork = e is java.io.IOException
                                            error = friendlyAuthError(e) ?: (e.message ?: "Something went wrong.")
                                        } finally { busy = false }
                                    }
                                }
                            }
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = {
                                    if (isRegister && registerStep > 1) { registerStep -= 1; authBlocker = null }
                                    else { page = "welcome"; error = null; authBlocker = null }
                                }) { Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White) }
                                Image(
                                    painter = painterResource(R.drawable.flopram_logo),
                                    contentDescription = "Flopram logo",
                                    modifier = Modifier.size(42.dp).clip(RoundedCornerShape(12.dp))
                                )
                                Spacer(Modifier.width(10.dp))
                                Column {
                                    Text("F L O P R A M", color = Cyan, fontSize = 9.sp, letterSpacing = 1.8.sp)
                                    // 4.4.5 — explicit white: the released
                                    // build rendered this heading near-black
                                    // on the dark background.
                                    Text(if (isRegister) "Create your account" else "Welcome back", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                            Spacer(Modifier.height(16.dp))
                            if (isRegister) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    for (step in 1..3) {
                                        Box(Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(if (step <= registerStep) Cyan else Color.White.copy(alpha = 0.2f)))
                                    }
                                }
                                Spacer(Modifier.height(8.dp))
                                Text(
                                    "Step $registerStep of 3 — " + when (registerStep) {
                                        1 -> "Account"
                                        2 -> "Profile"
                                        else -> "Business (optional)"
                                    },
                                    color = Muted, fontSize = 12.sp
                                )
                                Spacer(Modifier.height(12.dp))
                            }
                            Card(colors = CardDefaults.cardColors(containerColor = Panel.copy(alpha = .94f)), shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(20.dp)) {
                                    if (!isRegister) {
                                        Field("Email address", email, { email = it; emailError = null; authBlocker = null }, KeyboardType.Email)
                                        emailError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(12.dp))
                                        OutlinedTextField(
                                            value = password, onValueChange = { password = it; passwordError = null; authBlocker = null },
                                            label = { Text("Password") }, singleLine = true,
                                            visualTransformation = if (visiblePassword) VisualTransformation.None else PasswordVisualTransformation(),
                                            trailingIcon = { IconButton(onClick = { visiblePassword = !visiblePassword }) { Icon(if (visiblePassword) Icons.Default.VisibilityOff else Icons.Default.Visibility, contentDescription = "Toggle password visibility") } },
                                            modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape
                                        )
                                        passwordError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        TextButton(onClick = { page = "reset-request"; error = null; authBlocker = null }) { Text("Forgot password?") }
                                        error?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 13.sp) }
                                        authBlocker?.let { Text(it, color = Color(0xFFFFC46B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(14.dp))
                                        FlopramPrimaryButton(
                                            text = "Log in securely",
                                            enabled = !busy,
                                            loading = busy,
                                            onClick = submitAuth,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        if (authErrorIsNetwork && error != null) {
                                            Spacer(Modifier.height(10.dp))
                                            FlopramSecondaryButton(
                                                text = "Try again",
                                                enabled = !busy,
                                                onClick = submitAuth,
                                                modifier = Modifier.fillMaxWidth()
                                            )
                                        }
                                        Spacer(Modifier.height(10.dp))
                                        TextButton(onClick = { page = "register"; registerStep = 1; error = null; clearFieldErrors() }) {
                                            Text("New to Flopram? Create an account")
                                        }
                                        TextButton(onClick = { page = "link"; pairGeneration += 1; pairError = null }) {
                                            Text("Link an existing device", color = Cyan)
                                        }
                                    } else if (registerStep == 1) {
                                        Field("Username", username, { username = it; usernameError = null; authBlocker = null }, KeyboardType.Text)
                                        usernameError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(12.dp))
                                        Field("Email address", email, { email = it; emailError = null; authBlocker = null }, KeyboardType.Email)
                                        emailError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(12.dp))
                                        OutlinedTextField(
                                            value = password, onValueChange = { password = it; passwordError = null; authBlocker = null },
                                            label = { Text("Password (at least 6 characters)") }, singleLine = true,
                                            visualTransformation = if (visiblePassword) VisualTransformation.None else PasswordVisualTransformation(),
                                            trailingIcon = { IconButton(onClick = { visiblePassword = !visiblePassword }) { Icon(if (visiblePassword) Icons.Default.VisibilityOff else Icons.Default.Visibility, contentDescription = "Toggle password visibility") } },
                                            modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape
                                        )
                                        passwordError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        authBlocker?.let { Text(it, color = Color(0xFFFFC46B), fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp)) }
                                        Spacer(Modifier.height(14.dp))
                                        FlopramPrimaryButton(
                                            text = "Continue",
                                            enabled = !busy,
                                            onClick = { if (validateAccountStep()) { registerStep = 2; authBlocker = null } },
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        Spacer(Modifier.height(10.dp))
                                        TextButton(onClick = { page = "login"; error = null; clearFieldErrors() }) {
                                            Text("Already have an account? Log in")
                                        }
                                    } else if (registerStep == 2) {
                                        Field("Birthday (YYYY-MM-DD, optional)", birthday, { birthday = it; birthdayError = null; authBlocker = null }, KeyboardType.Ascii)
                                        birthdayError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(12.dp))
                                        Field("Phone number (optional)", phone, { phone = it }, KeyboardType.Phone)
                                        Spacer(Modifier.height(12.dp))
                                        Field("Country (optional)", country, { country = it }, KeyboardType.Text)
                                        Spacer(Modifier.height(12.dp))
                                        FlopramSecondaryButton(
                                            text = if (selectedAvatar == null) "Choose profile photo (optional)" else "Profile photo selected",
                                            onClick = { avatarPicker.launch("image/*") },
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        authBlocker?.let { Text(it, color = Color(0xFFFFC46B), fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp)) }
                                        Spacer(Modifier.height(14.dp))
                                        FlopramPrimaryButton(
                                            text = "Continue",
                                            enabled = !busy,
                                            onClick = { if (validateProfileStep()) { registerStep = 3; authBlocker = null } },
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        Spacer(Modifier.height(10.dp))
                                        TextButton(onClick = { registerStep = 1; authBlocker = null }) { Text("Back to account") }
                                    } else {
                                        Text("BUSINESS PROFILE (OPTIONAL)", color = Cyan, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                                        Spacer(Modifier.height(8.dp))
                                        Field("Business name", businessName, { businessName = it; businessError = null; authBlocker = null }, KeyboardType.Text)
                                        Spacer(Modifier.height(10.dp))
                                        Field("Business category", businessCategory, { businessCategory = it }, KeyboardType.Text)
                                        Spacer(Modifier.height(10.dp))
                                        Field("Business address", businessAddress, { businessAddress = it }, KeyboardType.Text)
                                        Spacer(Modifier.height(10.dp))
                                        Field("Business website (optional)", businessWebsite, { businessWebsite = it; businessError = null; authBlocker = null }, KeyboardType.Uri)
                                        Spacer(Modifier.height(10.dp))
                                        Field("Short business description", businessDescription, { businessDescription = it }, KeyboardType.Text)
                                        businessError?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        error?.let { Text(it, color = Color(0xFFFF8B9B), fontSize = 13.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        authBlocker?.let { Text(it, color = Color(0xFFFFC46B), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp)) }
                                        Spacer(Modifier.height(14.dp))
                                        FlopramPrimaryButton(
                                            text = "Create account",
                                            enabled = !busy,
                                            loading = busy,
                                            onClick = submitAuth,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        if (authErrorIsNetwork && error != null) {
                                            Spacer(Modifier.height(10.dp))
                                            FlopramSecondaryButton(
                                                text = "Try again",
                                                enabled = !busy,
                                                onClick = submitAuth,
                                                modifier = Modifier.fillMaxWidth()
                                            )
                                        }
                                        Spacer(Modifier.height(10.dp))
                                        TextButton(onClick = {
                                            businessName = ""; businessCategory = ""; businessAddress = ""; businessWebsite = ""; businessDescription = ""
                                            businessError = null; authBlocker = null
                                            submitAuth()
                                        }) { Text("Skip — create my account without a business profile") }
                                        TextButton(onClick = { registerStep = 2; authBlocker = null }) { Text("Back to profile") }
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(24.dp))
                    Text("By continuing, you agree to use Flopram responsibly.", color = Muted, fontSize = 11.sp)
                }
            }
            editingAvatar?.let { uri ->
                ImageEditorDialog(
                    sourceUri = uri,
                    onCancel = { editingAvatar = null },
                    onDone = { edited ->
                        editingAvatar = null
                        selectedAvatar = edited
                    }
                )
            }
            // The call overlay sits above every authenticated and signed-out
            // screen so a notification answer can render immediately, even
            // before the session/profile request finishes.
            FlopramCallOverlay(onClosed = {})
        }
    }
}



/**
 * 4.4.5 — map raw transport failures to plain language for auth screens.
 * OkHttp's message ("Failed to connect to /216.198.79.131:443") is a
 * diagnostic, never UI copy: the host/IP/port are logged for diagnostics
 * and the user sees the plain sentence plus a Retry button.
 *
 * Investigation (2026-12-08): 216.198.79.131 is a Vercel edge address
 * (ARIN VERCEL-05, 216.198.79.0/24). The login request used to go to
 * https://flopram.vercel.app/api/auth/login, and Vercel only proxies /api
 * to the real API server on Render — but those new edge ranges are
 * unreachable from the user's region (MTN Rwanda reports list this exact
 * IP; TCP/443 times out before TLS). The native REST base now points at
 * Render directly (see build.gradle.kts), so this is a fallback message
 * for any remaining network failure, not the primary path.
 */
private fun friendlyAuthError(e: Exception): String? {
    if (e is java.io.IOException) {
        Log.w("FlopramAuth", "Auth network failure: ${e.message}")
        return "Couldn't reach Flopram. Check your connection and try again."
    }
    return null
}

private fun isValidEmail(email: String): Boolean {
    val trimmed = email.trim()
    val at = trimmed.indexOf("@")
    return at > 0 && trimmed.indexOf("@", at + 1) == -1 &&
        trimmed.substringAfter("@").contains(".") && !trimmed.contains(" ")
}

private fun accountFromJson(json: JSONObject) = Account(
    id = json.optString("id"),
    username = json.optString("username"),
    email = json.optString("email"),
    avatar = json.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
    country = json.optString("localeCountry").takeIf { it.isNotBlank() && it != "null" },
    birthday = json.optString("dateOfBirth").takeIf { it.isNotBlank() && it != "null" },
    phone = json.optString("phone").takeIf { it.isNotBlank() && it != "null" },
    securityNotifications = json.optBoolean("securityNotifications", true),
    twoFactorEnabled = json.optBoolean("twoFactorEnabled", false),
    recoveryEmail = json.optString("recoveryEmail").takeIf { it.isNotBlank() && it != "null" },
    blockedUsers = json.optString("blockedUsers", "[]").ifBlank { "[]" },
    appLockEnabled = json.optBoolean("appLockEnabled", false),
    customStatus = json.optString("customStatus").takeIf { it.isNotBlank() && it != "null" },
    showReadReceipts = json.optBoolean("showReadReceipts", true),
    lastSeenVisibility = json.optString("lastSeenVisibility", "everyone"),
    profilePicVisibility = json.optString("profilePicVisibility", "everyone"),
    aboutVisibility = json.optString("aboutVisibility", "everyone"),
    statusVisibility = json.optString("statusVisibility", "everyone"),
    defaultDisappearingDuration = json.optInt("defaultDisappearingDuration", 0),
    groupsVisibility = json.optString("groupsVisibility", "everyone"),
    protectIpInCalls = json.optBoolean("protectIpInCalls", false),
    linkPreviewsDisabled = json.optBoolean("linkPreviewsDisabled", false)
)

private fun loadCachedAccount(prefs: android.content.SharedPreferences): Account? {
    val id = prefs.getString("account_id", null)
    val username = prefs.getString("account_username", null)
    val email = prefs.getString("account_email", null)
    if (id.isNullOrBlank() || username.isNullOrBlank() || email.isNullOrBlank()) return null
    return Account(
        id = id,
        username = username,
        email = email,
        avatar = prefs.getString("account_avatar", null),
        country = prefs.getString("account_country", null),
        birthday = prefs.getString("account_birthday", null),
        phone = prefs.getString("account_phone", null),
        securityNotifications = prefs.getBoolean("account_security_notifications", true),
        twoFactorEnabled = prefs.getBoolean("account_two_factor", false),
        recoveryEmail = prefs.getString("account_recovery_email", null),
        blockedUsers = prefs.getString("account_blocked_users", "[]") ?: "[]",
        appLockEnabled = prefs.getBoolean("account_app_lock", false),
        customStatus = prefs.getString("account_custom_status", null),
        showReadReceipts = prefs.getBoolean("privacy_read_receipts", true),
        lastSeenVisibility = prefs.getString("privacy_last_seen", "everyone") ?: "everyone",
        profilePicVisibility = prefs.getString("privacy_profile_pic", "everyone") ?: "everyone",
        aboutVisibility = prefs.getString("privacy_about", "everyone") ?: "everyone",
        statusVisibility = prefs.getString("privacy_status", "everyone") ?: "everyone",
        defaultDisappearingDuration = prefs.getInt("privacy_disappearing", 0),
        groupsVisibility = prefs.getString("privacy_groups", "everyone") ?: "everyone",
        protectIpInCalls = prefs.getBoolean("privacy_protect_ip", false),
        linkPreviewsDisabled = prefs.getBoolean("privacy_link_previews", false)
    )
}

private fun saveCachedAccount(prefs: android.content.SharedPreferences, account: Account) {
    prefs.edit()
        .putString("account_id", account.id)
        .putString("account_username", account.username)
        .putString("account_email", account.email)
        .putString("account_avatar", account.avatar)
        .putString("account_country", account.country)
        .putString("account_birthday", account.birthday)
        .putString("account_phone", account.phone)
        .putBoolean("account_security_notifications", account.securityNotifications)
        .putBoolean("account_two_factor", account.twoFactorEnabled)
        .putString("account_recovery_email", account.recoveryEmail)
        .putString("account_blocked_users", account.blockedUsers)
        .putBoolean("account_app_lock", account.appLockEnabled)
        .putString("account_custom_status", account.customStatus)
        .putBoolean("privacy_read_receipts", account.showReadReceipts)
        .putString("privacy_last_seen", account.lastSeenVisibility)
        .putString("privacy_profile_pic", account.profilePicVisibility)
        .putString("privacy_about", account.aboutVisibility)
        .putString("privacy_status", account.statusVisibility)
        .putInt("privacy_disappearing", account.defaultDisappearingDuration)
        .putString("privacy_groups", account.groupsVisibility)
        .putBoolean("privacy_protect_ip", account.protectIpInCalls)
        .putBoolean("privacy_link_previews", account.linkPreviewsDisabled)
        .apply()
}

private fun parseChats(array: JSONArray, currentUserId: String = ""): List<NativeChat> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val id = item.optString("id")
        if (id.isBlank()) continue
        val members = item.optJSONArray("members")
        val memberObjects = buildList {
            for (index in 0 until (members?.length() ?: 0)) {
                members?.optJSONObject(index)?.let { add(it) }
            }
        }
        val isGroup = item.optBoolean("isGroup", false)
        val other = if (isGroup) null else {
            memberObjects.firstOrNull { member ->
                val memberId = member.optString("id")
                memberId.isNotBlank() && memberId != currentUserId
            } ?: memberObjects.firstOrNull()
        }
        val otherName = other?.optString("username").orEmpty()
        val self = memberObjects.firstOrNull { it.optString("id") == currentUserId }
        val isMuted = self?.optBoolean("isMuted", false) ?: false
        val title = item.optString("name").takeIf { it.isNotBlank() && it != "null" }
            ?: otherName.takeIf { it.isNotBlank() } ?: "Conversation"
        val last = item.optJSONObject("lastMessage")
        val lastReadBy = parseNativeStringList(last?.opt("readBy"))
        val serverUnread = item.optInt("unreadCount", item.optInt("unread", 0)).coerceAtLeast(0)
        val lastSenderId = last?.optString("senderId")
        val inferredUnread = if (
            last != null &&
            currentUserId.isNotBlank() &&
            lastSenderId != null &&
            lastSenderId != currentUserId &&
            currentUserId !in lastReadBy
        ) 1 else 0
        val unread = maxOf(serverUnread, inferredUnread)
        val previewText = last?.optString("text").orEmpty()
        val preview = previewText.ifBlank {
            when (last?.optString("type")) {
                "image" -> "Photo"
                "video" -> "Video"
                "audio" -> "Voice note"
                "file" -> last.optString("fileName").ifBlank { "Document" }
                else -> "No messages yet"
            }
        }
        val isArchived = item.optBoolean("myArchived", item.optBoolean("isArchived", item.optBoolean("archived", false)))
        val updatedAt = item.optString("updatedAt", last?.optString("createdAt").orEmpty())
        val avatar = other?.optString("avatar")?.takeIf { it.isNotBlank() && it != "null" }
            ?: item.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
        val pinned = item.optJSONObject("pinnedMessage")
        add(
            NativeChat(
                id = id,
                title = title,
                preview = preview,
                unreadCount = unread,
                isGroup = isGroup,
                isArchived = isArchived,
                updatedAt = updatedAt,
                avatar = avatar,
                peerId = other?.optString("id")?.takeIf { it.isNotBlank() && it != currentUserId },
                isMuted = isMuted,
                memberIds = memberObjects.mapNotNull { it.optString("id").takeIf(String::isNotBlank) },
                pinnedMessageId = item.optString("pinnedMessageId").takeIf { it.isNotBlank() && it != "null" },
                pinnedText = pinned?.optString("text")?.takeIf { it.isNotBlank() && it != "null" },
                wallpaper = item.optString("wallpaper").takeIf { it.isNotBlank() && it != "null" },
                disappearingDuration = item.optInt("disappearingMessagesDuration", 0),
                previewSenderId = lastSenderId
            )
        )
    }
}

private fun parseCallHistory(array: JSONArray, currentUserId: String): List<NativeCallRecord> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val callerId = item.optString("callerId")
        val outgoing = callerId == currentUserId
        val peer = item.optJSONObject(if (outgoing) "callee" else "caller") ?: JSONObject()
        val peerId = peer.optString("id")
        if (peerId.isBlank()) continue
        add(
            NativeCallRecord(
                id = item.optString("id", "call-$i"),
                peerId = peerId,
                peerName = peer.optString("username").ifBlank { "Flopram user" },
                peerAvatar = peer.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                type = if (item.optString("type") == "video") CallMediaType.VIDEO else CallMediaType.VOICE,
                status = item.optString("status", "missed"),
                durationSeconds = if (item.isNull("duration")) null else item.optInt("duration"),
                outgoing = outgoing,
                createdAt = item.optString("createdAt")
            )
        )
    }
}

private fun parseContacts(array: JSONArray, currentUserId: String): List<NativeContact> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val id = item.optString("id")
        val username = item.optString("username")
        if (id.isBlank() || id == currentUserId || username.isBlank()) continue
        add(NativeContact(
            id = id,
            username = username,
            avatar = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
            online = item.optBoolean("online", false),
            lastSeen = item.optString("lastSeen").takeIf { it.isNotBlank() && it != "null" },
            customStatus = item.optString("customStatus").takeIf { it.isNotBlank() && it != "null" }
        ))
    }
}

private fun parseStatusGroups(array: JSONArray, currentUserId: String): List<NativeStatusGroup> = buildList {
    for (i in 0 until array.length()) {
        val group = array.optJSONObject(i) ?: continue
        val user = group.optJSONObject("user") ?: JSONObject()
        val userId = group.optString("userId").ifBlank { user.optString("id") }
        if (userId.isBlank()) continue
        val statusArray = group.optJSONArray("statuses") ?: JSONArray()
        val items = buildList {
            for (j in 0 until statusArray.length()) {
                val item = statusArray.optJSONObject(j) ?: continue
                val id = item.optString("id")
                if (id.isBlank()) continue
                val counts = item.optJSONObject("_count") ?: JSONObject()
                add(
                    NativeStatusItem(
                        id = id,
                        text = item.optString("text").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                        mediaUrl = item.optString("mediaUrl").takeIf { it.isNotBlank() && it != "null" },
                        mediaType = item.optString("mediaType").takeIf { it.isNotBlank() && it != "null" },
                        backgroundColor = item.optString("backgroundColor", "#16A34A"),
                        createdAt = item.optString("createdAt"),
                        viewed = item.optBoolean("viewed", false),
                        liked = item.optBoolean("liked", false),
                        likeCount = counts.optInt("likes", 0),
                        viewCount = counts.optInt("views", 0)
                    )
                )
            }
        }
        if (items.isEmpty()) continue
        add(
            NativeStatusGroup(
                userId = userId,
                username = user.optString("username").ifBlank { "Flopram user" },
                avatar = user.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                statuses = items,
                allViewed = group.optBoolean("allViewed", items.all { it.viewed }),
                isMine = userId == currentUserId
            )
        )
    }
}

private fun parseGroupStatusFeeds(
    feeds: List<Pair<NativeChat, JSONArray>>,
    currentUserId: String
): List<NativeStatusGroup> = buildList {
    feeds.forEach { (chat, array) ->
        val items = buildList {
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                val id = item.optString("id")
                if (id.isBlank()) continue
                val author = item.optJSONObject("user") ?: JSONObject()
                val authorId = item.optString("userId").ifBlank { author.optString("id") }
                add(
                    NativeStatusItem(
                        id = id,
                        text = item.optString("text").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                        mediaUrl = item.optString("mediaUrl").takeIf { it.isNotBlank() && it != "null" },
                        mediaType = item.optString("mediaType").takeIf { it.isNotBlank() && it != "null" },
                        backgroundColor = item.optString("backgroundColor", "#16A34A"),
                        createdAt = item.optString("createdAt"),
                        viewed = false,
                        liked = false,
                        likeCount = 0,
                        viewCount = 0,
                        authorId = authorId,
                        authorName = author.optString("username").ifBlank { "Flopram user" },
                        authorAvatar = author.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                    )
                )
            }
        }
        if (items.isEmpty()) return@forEach
        val latest = items.first()
        add(
            NativeStatusGroup(
                userId = latest.authorId,
                username = latest.authorName,
                avatar = latest.authorAvatar,
                statuses = items,
                allViewed = false,
                isMine = latest.authorId == currentUserId,
                groupChatId = chat.id,
                title = chat.title
            )
        )
    }
}

private fun parseChannels(array: JSONArray, currentUserId: String): List<NativeChannel> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val id = item.optString("id")
        if (id.isBlank()) continue
        val creator = item.optJSONObject("creator") ?: JSONObject()
        val counts = item.optJSONObject("_count") ?: JSONObject()
        add(
            NativeChannel(
                id = id,
                name = item.optString("name").ifBlank { "Channel" },
                description = item.optString("description").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                avatar = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                creatorName = creator.optString("username").ifBlank { "Flopram" },
                followerCount = counts.optInt("followers", 0),
                messageCount = counts.optInt("messages", 0),
                isFollowing = item.optBoolean("isFollowing", false),
                isOwner = creator.optString("id") == currentUserId
            )
        )
    }
}

private fun parseChannelMessages(array: JSONArray): List<NativeChannelMessage> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val id = item.optString("id")
        if (id.isBlank()) continue
        add(
            NativeChannelMessage(
                id = id,
                text = item.optString("text").takeIf { it.isNotBlank() && it != "null" }.orEmpty(),
                mediaUrl = item.optString("fileUrl").takeIf { it.isNotBlank() && it != "null" },
                createdAt = item.optString("createdAt")
            )
        )
    }
}.reversed()

internal fun parseMessages(array: JSONArray): List<NativeMessage> = buildList {
    for (i in 0 until array.length()) {
        val item = array.optJSONObject(i) ?: continue
        val sender = item.optJSONObject("sender")
        val rawText = item.optString("text")
        val paymentPayload = if (rawText.trimStart().startsWith("{")) {
            runCatching { JSONObject(rawText) }
                .getOrNull()
                ?.takeIf { it.optString("type") == "payment" }
        } else null
        val text = when {
            paymentPayload != null -> ""
            item.optString("type") == "location" -> item.optString("locationData")
            item.optString("type") == "contact" -> item.optString("contactData")
            rawText.isNotBlank() -> rawText
            else -> "[Attachment]"
        }
        val location = runCatching { JSONObject(item.optString("locationData")) }.getOrNull()
        val contact = runCatching { JSONObject(item.optString("contactData")) }.getOrNull()
        val replyTo = item.optJSONObject("replyTo")
        val quotedStatusJson = item.optJSONObject("quotedStatus")
        val quotedStatus = quotedStatusJson?.let { quoted ->
            quoted.takeIf { it.optString("id").isNotBlank() }?.let {
                NativeQuotedStatus(
                    id = it.optString("id"),
                    text = it.optString("text").takeIf { value -> value.isNotBlank() && value != "null" },
                    mediaUrl = it.optString("mediaUrl").takeIf { value -> value.isNotBlank() && value != "null" },
                    mediaType = it.optString("mediaType").takeIf { value -> value.isNotBlank() && value != "null" },
                    backgroundColor = it.optString("backgroundColor").takeIf { value -> value.isNotBlank() && value != "null" },
                    username = it.optString("username").ifBlank { "Flopram user" },
                    groupChatId = it.optString("groupChatId").takeIf { value -> value.isNotBlank() && value != "null" }
                )
            }
        }
        val reactions = buildMap {
            val raw = item.opt("reactions")
            val objectValue = when (raw) {
                is JSONObject -> raw
                is String -> runCatching { JSONObject(raw) }.getOrNull()
                else -> null
            }
            objectValue?.keys()?.forEach { userId ->
                val emoji = objectValue.optString(userId)
                if (emoji.isNotBlank()) put(userId, emoji)
            }
        }
        add(NativeMessage(
            id = item.optString("id", "cached-$i"),
            text = text,
            sender = sender?.optString("username").orEmpty().ifBlank { "Flopram user" },
            time = nativeClockTime(item.optString("createdAt")),
            createdAtRaw = item.optString("createdAt"),
            type = when {
                paymentPayload != null -> "payment"
                location != null -> "location"
                contact != null -> "contact"
                else -> item.optString("type", "text").ifBlank { "text" }
            },
            fileUrl = item.optString("fileUrl").takeIf { it.isNotBlank() && it != "null" },
            fileName = item.optString("fileName").takeIf { it.isNotBlank() && it != "null" },
            fileSize = if (item.isNull("fileSize")) null else item.optLong("fileSize"),
            duration = if (item.isNull("duration")) null else item.optInt("duration"),
            senderId = sender?.optString("id")?.takeIf { it.isNotBlank() },
            reactions = reactions,
            replyToId = replyTo?.optString("id")?.takeIf { it.isNotBlank() },
            replyToText = replyTo?.optString("text")?.takeIf { it.isNotBlank() && it != "null" },
            replyToSender = replyTo?.optJSONObject("sender")?.optString("username")?.takeIf { it.isNotBlank() },
            quotedStatus = quotedStatus,
            edited = item.optBoolean("edited", false) || item.optInt("editCount", 0) > 0,
            voiceDuration = item.optInt("voiceDuration", 0).takeIf { it > 0 }
                ?: item.optInt("duration", 0).takeIf { it > 0 },
            voiceWaveform = item.optString("voiceWaveform").takeIf { it.isNotBlank() && it != "null" },
            forwardedFrom = item.optJSONObject("forwardedFrom")
                ?.optString("username")
                ?.takeIf { it.isNotBlank() && it != "null" },
            readBy = parseNativeStringList(item.opt("readBy")),
            delivered = parseNativeStringList(item.opt("deliveredTo")).isNotEmpty(),
            isStarred = item.optJSONObject("_count")?.optInt("starredBy", 0)?.let { it > 0 } ?: false,
            chatId = item.optString("chatId").takeIf { it.isNotBlank() && it != "null" },
            viewOnce = item.optBoolean("viewOnce", false),
            viewedAt = item.optString("viewedAt").takeIf { it.isNotBlank() && it != "null" },
            locationLat = location?.optDouble("lat")?.takeIf { !it.isNaN() },
            locationLng = location?.optDouble("lng")?.takeIf { !it.isNaN() },
            locationLabel = location?.optString("label")?.takeIf { it.isNotBlank() && it != "null" },
            contactName = contact?.optString("name")?.takeIf { it.isNotBlank() && it != "null" },
            contactPhone = contact?.optString("phone")?.takeIf { it.isNotBlank() && it != "null" },
            paymentAmount = paymentPayload?.optDouble("amount")?.takeIf { !it.isNaN() },
            paymentNote = paymentPayload?.optString("note")?.takeIf { it.isNotBlank() && it != "null" },
            paymentCurrency = paymentPayload?.optString("currency")?.takeIf { it.isNotBlank() && it != "null" }
        ))
    }
}

private fun isDeviceOnline(context: Context): Boolean {
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val network = manager.activeNetwork ?: return false
    val capabilities = manager.getNetworkCapabilities(network) ?: return false
    return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
}

/**
 * 4.4.5 — the welcome screen's bottom-anchored feature section. The old
 * welcome page was vertically centred with dead empty space below the
 * buttons; this compact grid advertises what Flopram already does so a
 * first-time user sees the capabilities before choosing Log in / Create.
 * Every entry is a shipped feature — nothing here is aspirational.
 */
@Composable
private fun WelcomeFeatureSection() {
    val features = listOf(
        Triple("Messaging", Icons.Filled.Chat, "Chats, groups, voice notes"),
        Triple("Voice & video calls", Icons.Filled.Videocam, "Real calls, in the app"),
        Triple("Statuses", Icons.Filled.CameraAlt, "24-hour updates"),
        Triple("Channels", Icons.Filled.Campaign, "Follow what matters"),
        Triple("Communities", Icons.Filled.Group, "Groups in one place"),
        Triple("Business & catalogue", Icons.Filled.Storefront, "Discover and shop"),
        Triple("AI tools", Icons.Filled.AutoAwesome, "Replies, analysis, translate"),
        Triple("Ghost Mode", Icons.Filled.VisibilityOff, "Anonymous rooms")
    )
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
            .background(Panel.copy(alpha = .94f)).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("WHAT FLOPRAM DOES", color = Cyan, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp)
        features.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { (title, icon, supporting) ->
                    Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                        FlopramIconTile(icon = icon, size = 36.dp)
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text(title, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            Text(supporting, color = Muted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun BrandMark() {
    Image(
        painter = painterResource(R.drawable.flopram_logo),
        contentDescription = "Flopram logo",
        contentScale = androidx.compose.ui.layout.ContentScale.Fit,
        modifier = Modifier.size(84.dp).clip(RoundedCornerShape(24.dp))
    )
}

@Composable
private fun Field(label: String, value: String, onValue: (String) -> Unit, type: KeyboardType) {
    OutlinedTextField(
        value = value, onValueChange = onValue, label = { Text(label) },
        singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = type),
        modifier = Modifier.fillMaxWidth(), shape = FlopramFieldShape
    )
}
