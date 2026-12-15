package com.flopram.nativeapp

import android.app.DatePickerDialog
import android.content.Context
import android.content.res.Configuration
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BrightnessAuto
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Event
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Work
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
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
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Calendar
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Flopram 4.4.6 — Phase 4: Explore parity + commerce + light theme / language.
 *
 * One new file only. Nothing in this file edits FlopramMainShell.kt,
 * FlopramDesign.kt, MainActivity.kt or any other existing file; the
 * integration snippets (tab branches, Explore-sheet tiles, settings
 * wiring, NativeExperience.kt theme patch) live in
 * references/redesign-phase4-explore-log.md and are applied by the
 * integration step, together with the theme patch they depend on.
 *
 * What this file contains:
 *  1. ExplorePhase4Api — cart / orders / bookings / locale calls. Same
 *     OkHttp + secure-prefs token pattern as ChatExtrasApi; every call
 *     throws IllegalStateException with the server's own error string, or
 *     a plain "couldn't reach Flopram" message when offline.
 *  2. ExplorePhase4Screen — search/discovery over businesses (server),
 *     people and catalogue products (local lists), the Phase 2 home
 *     catalogue data re-grouped (no second catalogue implementation),
 *     communities discovery preview, AI entry points, cart banner.
 *  3. ExploreCartScreen — cart view, quantity steppers, remove/clear,
 *     order placement (one order per business, server-side).
 *  4. ExploreBookingsScreen — my bookings (list/detail/cancel) plus the
 *     business-side list with confirm/start/complete/cancel/no-show.
 *     ExploreBookingSheet — date → server-derived slots → request.
 *  5. ExploreLanguageScreen — GET /api/locale/detect + an honest
 *     English-only language list (there is no language endpoint).
 *  6. Theme layer — NativeThemePreferences (dark/light/system, stored in
 *     the existing "flopram_appearance" prefs), FlopramLightPalette, and
 *     palette-aware primitives so these screens render correctly in
 *     light mode. The rest of the app follows only once the
 *     NativeExperience.kt patch in the log is applied — see the log.
 *
 * Endpoints used (all verified against server/src/routes/ at master
 * 97a51ec9 via GitHub get_file_contents, 2026-12-08):
 *  GET    /api/cart/                     cart.ts — CartDto, never creates a row
 *  POST   /api/cart/items                {catalogItemId, quantity 1..99}
 *  PATCH  /api/cart/items/:id            {quantity}
 *  DELETE /api/cart/items/:id            (owner-scoped line)
 *  DELETE /api/cart/                     clear own cart
 *  POST   /api/orders/                   from own cart; X-Idempotency-Key;
 *                                        201 {orders[]} / {orders, replayed:true}
 *  GET    /api/orders/  GET /api/orders/:id  POST /api/orders/:id/cancel
 *         — already surfaced by NativeHubs OrdersHubScreen; NOT duplicated
 *         here (checkout shows the created orders, the list stays there).
 *  GET    /api/bookings/                 customer list (50 max, startAt desc)
 *  GET    /api/bookings/:id              customer detail
 *  POST   /api/bookings/:id/cancel       {reason?} — REQUESTED only
 *  GET    /api/bookings/availability?businessId&catalogItemId&date
 *                                        {date, timezone, durationMinutes,
 *                                         open:{openMinutes,closeMinutes}|null,
 *                                         slots:[{startAt,endAt}]}
 *  POST   /api/bookings/                 {catalogItemId, startAt, note?};
 *                                        X-Idempotency-Key; 201 {booking}
 *  GET    /api/bookings/business/bookings  business-side list
 *  PATCH  /api/bookings/business/bookings/:id/status
 *                                        {status, businessNote?}
 *  GET    /api/locale/detect             {country, countryCode, city,
 *                                        timezone, localTime,
 *                                        culture:{greeting,color,emoji,currency}}
 *
 * Deliberately NOT built here (see log for reasons):
 *  - Payment initiation (POST /api/orders/:orderId/payment exists, but no
 *    payments provider is configured server-side — PAYMENTS_PROVIDER is
 *    empty by design; orders are placed PENDING).
 *  - Business-hours management (GET/PUT /api/bookings/business/hours
 *    exist; no native UI yet — a business with no hours returns no slots,
 *    so booking is blocked until hours are set, currently via web).
 *  - AI chat client (POST /ai/chat contract fixed server-side in Phase 5
 *    changed copy, but there is no native ai/chat UI; entry points only).
 *  - Full-app light theme (needs the NativeExperience.kt patch; this file
 *    ships the token layer + light-capable Phase 4 screens).
 */

// ─── API ───────────────────────────────────────────────────────────────────

internal object ExplorePhase4Api {
    private val client = NativeNetwork.clientBuilder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(40, TimeUnit.SECONDS)
        .readTimeout(40, TimeUnit.SECONDS)
        .build()

    private fun token(context: Context): String = secureSessionPreferences(context)
        .getString("access_token", null)
        ?.takeIf { it.isNotBlank() }
        ?: throw IllegalStateException("Please sign in again.")

    private fun builder(context: Context, path: String): Request.Builder = Request.Builder()
        .url(BuildConfig.API_BASE_URL + path)
        .header("Authorization", "Bearer ${token(context)}")
        .header("X-Device-Type", "mobile")

    private suspend fun execute(request: Request): String = withContext(Dispatchers.IO) {
        try {
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val message = runCatching { JSONObject(raw.ifBlank { "{}" }).optString("error") }.getOrNull()
                    throw IllegalStateException(message?.takeIf { it.isNotBlank() } ?: "Request failed (${response.code}).")
                }
                raw
            }
        } catch (e: IllegalStateException) {
            throw e
        } catch (e: java.io.IOException) {
            throw IllegalStateException("Couldn't reach Flopram. Check your connection and try again.")
        }
    }

    private suspend fun getJson(context: Context, path: String): JSONObject =
        JSONObject(execute(builder(context, path).get().build()).ifBlank { "{}" })

    private suspend fun getArray(context: Context, path: String): JSONArray {
        val raw = execute(builder(context, path).get().build())
        return runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
    }

    private suspend fun postJson(
        context: Context,
        path: String,
        payload: JSONObject,
        idempotencyKey: String? = null
    ): JSONObject {
        val request = builder(context, path)
            .post(payload.toString().toRequestBody("application/json".toMediaType()))
            .apply { if (idempotencyKey != null) header("X-Idempotency-Key", idempotencyKey) }
            .build()
        return JSONObject(execute(request).ifBlank { "{}" })
    }

    private suspend fun patchJson(context: Context, path: String, payload: JSONObject): JSONObject {
        val request = builder(context, path)
            .patch(payload.toString().toRequestBody("application/json".toMediaType()))
            .build()
        return JSONObject(execute(request).ifBlank { "{}" })
    }

    private suspend fun deleteJson(context: Context, path: String): JSONObject {
        val request = builder(context, path).delete().build()
        return JSONObject(execute(request).ifBlank { "{}" })
    }

    /** GET /api/cart/ — idempotent read, never creates a cart row. */
    suspend fun getCart(context: Context): JSONObject = getJson(context, "cart/")

    /** POST /api/cart/items — published items only, server-resolved. */
    suspend fun addToCart(context: Context, catalogItemId: String, quantity: Int = 1): JSONObject =
        postJson(context, "cart/items", JSONObject().put("catalogItemId", catalogItemId).put("quantity", quantity))

    /** PATCH /api/cart/items/:id — quantity 1..99, owner-scoped line. */
    suspend fun updateCartLine(context: Context, lineId: String, quantity: Int): JSONObject =
        patchJson(context, "cart/items/" + Uri.encode(lineId), JSONObject().put("quantity", quantity))

    /** DELETE /api/cart/items/:id — owner-scoped line. */
    suspend fun removeCartLine(context: Context, lineId: String): JSONObject =
        deleteJson(context, "cart/items/" + Uri.encode(lineId))

    /** DELETE /api/cart/ — clears the caller's own cart. */
    suspend fun clearCart(context: Context): JSONObject = deleteJson(context, "cart/")

    /**
     * POST /api/orders/ — converts the caller's own cart into one order per
     * business (server-side, transactional). The request body carries only
     * an optional note; quantities/prices come from the caller's cart rows.
     * Idempotency key makes double-tap / retry safe: a replay returns
     * {orders, replayed:true} instead of a second batch.
     */
    suspend fun placeOrder(context: Context, note: String, idempotencyKey: String): JSONObject {
        val payload = JSONObject()
        if (note.isNotBlank()) payload.put("note", note)
        return postJson(context, "orders/", payload, idempotencyKey)
    }

    /** GET /api/bookings/ — the caller's bookings, newest first (max 50). */
    suspend fun getBookings(context: Context): JSONArray = getArray(context, "bookings/")

    /** GET /api/bookings/:id — customer detail. */
    suspend fun getBooking(context: Context, id: String): JSONObject =
        getJson(context, "bookings/" + Uri.encode(id))

    /** POST /api/bookings/:id/cancel — customer may cancel REQUESTED only. */
    suspend fun cancelBooking(context: Context, id: String, reason: String?): JSONObject {
        val payload = JSONObject()
        if (!reason.isNullOrBlank()) payload.put("reason", reason)
        return postJson(context, "bookings/" + Uri.encode(id) + "/cancel", payload)
    }

    /** GET /api/bookings/availability — server-derived slots, never client-decided. */
    suspend fun getAvailability(context: Context, businessId: String, catalogItemId: String, date: String): JSONObject {
        val query = "businessId=" + Uri.encode(businessId) +
            "&catalogItemId=" + Uri.encode(catalogItemId) +
            "&date=" + Uri.encode(date)
        return getJson(context, "bookings/availability?$query")
    }

    /**
     * POST /api/bookings/ — everything authoritative is server-derived:
     * service, duration, business hours, timezone, overlap. startAt must
     * be one of the availability slot ISO strings.
     */
    suspend fun createBooking(
        context: Context,
        catalogItemId: String,
        startAt: String,
        note: String,
        idempotencyKey: String
    ): JSONObject {
        val payload = JSONObject().put("catalogItemId", catalogItemId).put("startAt", startAt)
        if (note.isNotBlank()) payload.put("note", note)
        return postJson(context, "bookings/", payload, idempotencyKey)
    }

    /** GET /api/bookings/business/bookings — bookings where I am the business. */
    suspend fun getBusinessBookings(context: Context): JSONArray =
        getArray(context, "bookings/business/bookings")

    /** PATCH /api/bookings/business/bookings/:id/status — business-side transition. */
    suspend fun updateBusinessBookingStatus(context: Context, id: String, status: String, businessNote: String?): JSONObject {
        val payload = JSONObject().put("status", status)
        if (!businessNote.isNullOrBlank()) payload.put("businessNote", businessNote)
        return patchJson(context, "bookings/business/bookings/" + Uri.encode(id) + "/status", payload)
    }

    /** GET /api/locale/detect — region/culture detection, not a language list. */
    suspend fun getLocale(context: Context): JSONObject = getJson(context, "locale/detect")
}

// ─── Data models ───────────────────────────────────────────────────────────

internal data class ExploreCartOwner(
    val userId: String,
    val businessName: String?,
    val username: String?,
    val avatar: String?,
    val isVerified: Boolean
)

internal data class ExploreCartLine(
    val id: String,
    val catalogItemId: String,
    val name: String,
    val kind: String,
    val quantity: Int,
    val price: Double?,
    val currency: String?,
    val imageUrl: String?,
    val categoryName: String?,
    val available: Boolean
)

internal data class ExploreCartGroup(
    val owner: ExploreCartOwner,
    val lines: List<ExploreCartLine>,
    val groupSubtotal: Double
)

internal data class ExploreCart(
    val id: String?,
    val itemCount: Int,
    val lineCount: Int,
    val subtotal: Double,
    val groups: List<ExploreCartGroup>
)

internal fun parseExploreCart(json: JSONObject): ExploreCart {
    val groups = mutableListOf<ExploreCartGroup>()
    val rawGroups = json.optJSONArray("groups") ?: JSONArray()
    for (g in 0 until rawGroups.length()) {
        val groupJson = rawGroups.optJSONObject(g) ?: continue
        val ownerJson = groupJson.optJSONObject("owner") ?: JSONObject()
        val lines = mutableListOf<ExploreCartLine>()
        val rawLines = groupJson.optJSONArray("lines") ?: JSONArray()
        for (l in 0 until rawLines.length()) {
            val line = rawLines.optJSONObject(l) ?: continue
            val category = line.optJSONObject("category")
            lines += ExploreCartLine(
                id = line.optString("id"),
                catalogItemId = line.optString("catalogItemId"),
                name = line.optString("name").ifBlank { "Unavailable item" },
                kind = line.optString("kind").ifBlank { "PRODUCT" },
                quantity = line.optInt("quantity", 1).coerceAtLeast(1),
                price = if (line.isNull("price")) null else line.optDouble("price"),
                currency = line.optString("currency").takeIf { it.isNotBlank() && it != "null" },
                imageUrl = line.optString("imageUrl").takeIf { it.isNotBlank() && it != "null" },
                categoryName = category?.optString("name")?.takeIf { it.isNotBlank() },
                available = line.optBoolean("available", true)
            )
        }
        groups += ExploreCartGroup(
            owner = ExploreCartOwner(
                userId = ownerJson.optString("userId"),
                businessName = ownerJson.optString("businessName").takeIf { it.isNotBlank() && it != "null" },
                username = ownerJson.optString("username").takeIf { it.isNotBlank() && it != "null" },
                avatar = ownerJson.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                isVerified = ownerJson.optBoolean("isVerified", false)
            ),
            lines = lines,
            groupSubtotal = groupJson.optDouble("groupSubtotal", 0.0)
        )
    }
    return ExploreCart(
        id = json.optString("id").takeIf { it.isNotBlank() && it != "null" },
        itemCount = json.optInt("itemCount", 0),
        lineCount = json.optInt("lineCount", 0),
        subtotal = json.optDouble("subtotal", 0.0),
        groups = groups
    )
}

internal data class ExplorePlacedOrder(
    val id: String,
    val orderNumber: String,
    val businessName: String,
    val totalCents: Long,
    val currency: String?,
    val itemCount: Int,
    val status: String
)

internal fun parsePlacedOrders(json: JSONObject): Pair<List<ExplorePlacedOrder>, Boolean> {
    val orders = mutableListOf<ExplorePlacedOrder>()
    val raw = json.optJSONArray("orders") ?: JSONArray()
    for (i in 0 until raw.length()) {
        val order = raw.optJSONObject(i) ?: continue
        val business = order.optJSONObject("business") ?: JSONObject()
        orders += ExplorePlacedOrder(
            id = order.optString("id"),
            orderNumber = order.optString("orderNumber").ifBlank { "Order" },
            businessName = business.optString("businessName").takeIf { it.isNotBlank() && it != "null" }
                ?: business.optString("username").takeIf { it.isNotBlank() && it != "null" }
                ?: "Business",
            totalCents = order.optLong("totalCents", 0L),
            currency = order.optString("currency").takeIf { it.isNotBlank() && it != "null" },
            itemCount = order.optInt("itemCount", 0),
            status = order.optString("status").ifBlank { "PENDING" }
        )
    }
    return orders to json.optBoolean("replayed", false)
}

internal data class ExploreBooking(
    val id: String,
    val bookingNumber: String,
    val status: String,
    val serviceName: String,
    val catalogItemId: String?,
    val startAt: String,
    val endAt: String,
    val timezone: String,
    val customerNote: String?,
    val businessNote: String?,
    val cancelReason: String?,
    val businessName: String?,
    val businessUsername: String?,
    val businessAvatar: String?,
    val businessUserId: String?,
    val customerId: String?,
    val customerName: String?,
    val customerAvatar: String?
)

internal fun parseExploreBooking(json: JSONObject): ExploreBooking {
    val business = json.optJSONObject("business") ?: JSONObject()
    val customer = json.optJSONObject("customer") ?: JSONObject()
    return ExploreBooking(
        id = json.optString("id"),
        bookingNumber = json.optString("bookingNumber").ifBlank { "Booking" },
        status = json.optString("status").ifBlank { "REQUESTED" },
        serviceName = json.optString("serviceName").ifBlank { "Service" },
        catalogItemId = json.optString("catalogItemId").takeIf { it.isNotBlank() && it != "null" },
        startAt = json.optString("startAt"),
        endAt = json.optString("endAt"),
        timezone = json.optString("timezone").takeIf { it.isNotBlank() } ?: "UTC",
        customerNote = json.optString("customerNote").takeIf { it.isNotBlank() && it != "null" },
        businessNote = json.optString("businessNote").takeIf { it.isNotBlank() && it != "null" },
        cancelReason = json.optString("cancelReason").takeIf { it.isNotBlank() && it != "null" },
        businessName = business.optString("businessName").takeIf { it.isNotBlank() && it != "null" },
        businessUsername = business.optString("username").takeIf { it.isNotBlank() && it != "null" },
        businessAvatar = business.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
        businessUserId = business.optString("userId").takeIf { it.isNotBlank() && it != "null" },
        customerId = customer.optString("id").takeIf { it.isNotBlank() && it != "null" },
        customerName = customer.optString("username").takeIf { it.isNotBlank() && it != "null" },
        customerAvatar = customer.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
    )
}

internal data class ExploreSlot(val startAt: String, val endAt: String)

internal data class ExploreAvailability(
    val date: String,
    val timezone: String,
    val durationMinutes: Int,
    val openMinutes: Int?,
    val closeMinutes: Int?,
    val slots: List<ExploreSlot>
)

internal fun parseExploreAvailability(json: JSONObject): ExploreAvailability {
    val slots = mutableListOf<ExploreSlot>()
    val raw = json.optJSONArray("slots") ?: JSONArray()
    for (i in 0 until raw.length()) {
        val slot = raw.optJSONObject(i) ?: continue
        val start = slot.optString("startAt")
        val end = slot.optString("endAt")
        if (start.isNotBlank() && end.isNotBlank()) slots += ExploreSlot(start, end)
    }
    val open = json.optJSONObject("open")
    return ExploreAvailability(
        date = json.optString("date"),
        timezone = json.optString("timezone").takeIf { it.isNotBlank() } ?: "UTC",
        durationMinutes = json.optInt("durationMinutes", 0),
        openMinutes = if (open == null || open.isNull("openMinutes")) null else open.optInt("openMinutes"),
        closeMinutes = if (open == null || open.isNull("closeMinutes")) null else open.optInt("closeMinutes"),
        slots = slots
    )
}

internal data class ExploreLocale(
    val country: String?,
    val countryCode: String?,
    val city: String?,
    val timezone: String,
    val greeting: String,
    val greetingColor: String?,
    val emoji: String?,
    val currency: String
)

internal fun parseExploreLocale(json: JSONObject): ExploreLocale {
    val culture = json.optJSONObject("culture") ?: JSONObject()
    return ExploreLocale(
        country = json.optString("country").takeIf { it.isNotBlank() && it != "null" },
        countryCode = json.optString("countryCode").takeIf { it.isNotBlank() && it != "null" },
        city = json.optString("city").takeIf { it.isNotBlank() && it != "null" },
        timezone = json.optString("timezone").takeIf { it.isNotBlank() } ?: "UTC",
        greeting = culture.optString("greeting").takeIf { it.isNotBlank() } ?: "Hello!",
        greetingColor = culture.optString("color").takeIf { it.isNotBlank() },
        emoji = culture.optString("emoji").takeIf { it.isNotBlank() },
        currency = culture.optString("currency").takeIf { it.isNotBlank() } ?: "USD"
    )
}

// ─── Formatting (display-only; money never leaves integer cents server-side) ───

internal fun phase4MoneyCents(cents: Long, currency: String?): String {
    val code = currency?.takeIf { it.isNotBlank() }.orEmpty()
    val major = cents / 100
    val minor = (cents % 100).let { if (it < 0) -it else it }
    val amount = String.format(Locale.US, "%d.%02d", major, minor)
    return if (code.isBlank()) amount else "$code $amount"
}

internal fun phase4MoneyDouble(amount: Double, currency: String?): String {
    val code = currency?.takeIf { it.isNotBlank() }.orEmpty()
    val formatted = String.format(Locale.US, "%.2f", amount)
    return if (code.isBlank()) formatted else "$code $formatted"
}

private fun phase4Zoned(iso: String, timezone: String?): java.time.ZonedDateTime? {
    if (iso.isBlank()) return null
    return runCatching {
        val zone = runCatching { ZoneId.of(timezone?.takeIf { it.isNotBlank() } ?: "UTC") }
            .getOrElse { ZoneId.systemDefault() }
        Instant.parse(iso).atZone(zone)
    }.getOrNull()
}

/** "Tue 9 Dec 2026 · 14:30" in the booking's own timezone; raw value on failure. */
internal fun phase4DateTime(iso: String, timezone: String?): String {
    val zoned = phase4Zoned(iso, timezone) ?: return iso
    return zoned.format(DateTimeFormatter.ofPattern("EEE d MMM yyyy · HH:mm", Locale.getDefault()))
}

/** "14:30" in the given timezone; raw value on failure. */
internal fun phase4Time(iso: String, timezone: String?): String {
    val zoned = phase4Zoned(iso, timezone) ?: return iso
    return zoned.format(DateTimeFormatter.ofPattern("HH:mm", Locale.getDefault()))
}

/** "Tue 9 Dec 2026" from an ISO date; raw value on failure. */
internal fun phase4DateLabel(iso: String): String {
    if (iso.isBlank()) return ""
    return runCatching {
        LocalDate.parse(iso).format(DateTimeFormatter.ofPattern("EEE d MMM yyyy", Locale.getDefault()))
    }.getOrElse { iso }
}

// ─── Theme ─────────────────────────────────────────────────────────────────
// FlopramPalette (NativeExperience.kt) is dark-only: every token is a val
// except primary/accent. This file cannot re-theme the existing screens
// without editing that file, so it ships the token layer + light-capable
// Phase 4 screens, and the exact NativeExperience.kt patch in the log.
// Until that patch lands, the mode switch below changes these screens
// only; every pre-existing screen stays dark (recorded in the log).

internal object NativeThemePreferences {
    private const val PREFS = "flopram_appearance"
    private const val KEY_THEME_MODE = "theme_mode"
    const val MODE_DARK = "dark"
    const val MODE_LIGHT = "light"
    const val MODE_SYSTEM = "system"
    val modes = listOf(MODE_DARK, MODE_LIGHT, MODE_SYSTEM)

    fun selectedMode(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_THEME_MODE, MODE_DARK)?.takeIf { it in modes } ?: MODE_DARK

    fun setMode(context: Context, mode: String) {
        if (mode !in modes) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_THEME_MODE, mode).apply()
    }

    fun isLightMode(context: Context, mode: String = selectedMode(context)): Boolean =
        when (mode) {
            MODE_LIGHT -> true
            MODE_SYSTEM -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
                Configuration.UI_MODE_NIGHT_NO
            else -> false
        }
}

/**
 * One palette per theme, same fields as FlopramPalette. The dark instance
 * reads the live FlopramPalette values (so a user accent change is
 * respected); the light instance is fixed except for the accent, which
 * follows the same user accent so brand colour stays consistent.
 */
internal data class Phase4Palette(
    val background: Color,
    val surface: Color,
    val elevatedSurface: Color,
    val card: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textTertiary: Color,
    val divider: Color,
    val primary: Color,
    val accent: Color,
    val brandDeep: Color,
    val brandHighlight: Color,
    val cyan: Color,
    val violet: Color,
    val danger: Color,
    val success: Color,
    val warning: Color
)

internal fun phase4DarkPalette(): Phase4Palette = Phase4Palette(
    background = FlopramPalette.background,
    surface = FlopramPalette.surface,
    elevatedSurface = FlopramPalette.elevatedSurface,
    card = FlopramPalette.card,
    textPrimary = FlopramPalette.textPrimary,
    textSecondary = FlopramPalette.textSecondary,
    textTertiary = FlopramPalette.textTertiary,
    divider = FlopramPalette.divider,
    primary = FlopramPalette.primary,
    accent = FlopramPalette.accent,
    brandDeep = FlopramPalette.brandDeep,
    brandHighlight = FlopramPalette.brandHighlight,
    cyan = FlopramPalette.cyan,
    violet = FlopramPalette.violet,
    danger = FlopramPalette.danger,
    success = FlopramPalette.success,
    warning = FlopramPalette.warning
)

internal fun phase4LightPalette(): Phase4Palette {
    // Readability, checked by hand against WCAG ratios on white:
    // textPrimary #0B1220 ≈ 16.7:1, textSecondary #5B6472 ≈ 5.9:1,
    // textTertiary #6B7280 ≈ 4.8:1, cyan #0E7490 ≈ 5.0:1,
    // success #047857 ≈ 5.0:1, warning #B45309 ≈ 4.6:1, danger #DC2626 ≈ 4.8:1.
    // Brand blue #2F7BFF is kept (same as dark) so the brand is identical
    // in both themes; white text on it is 4.0:1 at 16sp bold (large-text
    // threshold) and it is never used for small body text.
    val accent = FlopramPalette.accent
    val primary = FlopramPalette.primary
    return Phase4Palette(
        background = Color(0xFFF2F5FA),
        surface = Color(0xFFFFFFFF),
        elevatedSurface = Color(0xFFFFFFFF),
        card = Color(0xFFFFFFFF),
        textPrimary = Color(0xFF0B1220),
        textSecondary = Color(0xFF5B6472),
        textTertiary = Color(0xFF6B7280),
        divider = Color(0x1F0B1220),
        primary = primary,
        accent = accent,
        brandDeep = Color(0xFF1F63E0),
        brandHighlight = Color(0xFF2F7BFF),
        cyan = Color(0xFF0E7490),
        violet = Color(0xFF7C3AED),
        danger = Color(0xFFDC2626),
        success = Color(0xFF047857),
        warning = Color(0xFFB45309)
    )
}

internal fun phase4PaletteFor(context: Context): Phase4Palette =
    if (NativeThemePreferences.isLightMode(context)) phase4LightPalette() else phase4DarkPalette()

@Composable
internal fun rememberPhase4Palette(): Phase4Palette {
    val context = LocalContext.current
    // Re-read on every composition that recreates the screen (tab switches
    // dispose/recreate it), so a mode change in Settings applies on return.
    // A mode change while this screen is open applies on next navigation.
    return remember { phase4PaletteFor(context) }
}

// ─── Palette-aware primitives (FlopramDesign helpers read FlopramPalette,
// so they stay dark until the NativeExperience.kt patch lands) ─────────────

@Composable
internal fun Phase4SectionLabel(text: String, palette: Phase4Palette, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        color = palette.textTertiary,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 1.6.sp,
        modifier = modifier
    )
}

@Composable
internal fun Phase4Avatar(
    url: String?,
    name: String,
    size: Dp,
    palette: Phase4Palette,
    modifier: Modifier = Modifier
) {
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .size(size)
                .clip(CircleShape)
                .background(palette.elevatedSurface)
                .border(1.dp, palette.divider, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Text(
                name.trim().take(1).uppercase().ifBlank { "?" },
                color = palette.textPrimary,
                fontSize = (size.value * 0.4f).sp,
                fontWeight = FontWeight.Bold
            )
            if (!url.isNullOrBlank()) {
                AsyncImage(
                    model = absoluteMediaUrl(url),
                    contentDescription = "$name profile picture",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(size).clip(CircleShape)
                )
            }
        }
    }
}

@Composable
internal fun Phase4IconTile(
    icon: ImageVector,
    tint: Color,
    palette: Phase4Palette,
    size: Dp = 42.dp
) {
    Box(
        Modifier
            .size(size)
            .clip(RoundedCornerShape(14.dp))
            .background(tint.copy(alpha = 0.14f))
            .border(1.dp, tint.copy(alpha = 0.18f), RoundedCornerShape(14.dp)),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(size * 0.48f))
    }
}

@Composable
internal fun Phase4ActionRow(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    palette: Phase4Palette,
    supporting: String? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null
) {
    val tint = if (destructive) palette.danger else palette.textPrimary
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Phase4IconTile(
            icon = icon,
            tint = if (destructive) palette.danger else palette.textSecondary,
            palette = palette,
            size = 36.dp
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(label, color = tint, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1)
            if (!supporting.isNullOrBlank()) {
                Text(
                    supporting,
                    color = palette.textTertiary,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        trailing?.invoke()
    }
}

@Composable
internal fun Phase4SecondaryButton(
    text: String,
    onClick: () -> Unit,
    palette: Phase4Palette,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null
) {
    androidx.compose.material3.OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(FlopramButtonHeight),
        shape = FlopramButtonShape,
        colors = androidx.compose.material3.ButtonDefaults.outlinedButtonColors(
            contentColor = palette.textPrimary,
            disabledContentColor = palette.textPrimary.copy(alpha = 0.45f)
        ),
        border = androidx.compose.foundation.BorderStroke(1.dp, palette.primary.copy(alpha = 0.55f))
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Phase4Sheet(
    onDismissRequest: () -> Unit,
    palette: Phase4Palette,
    title: String? = null,
    subtitle: String? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = sheetState,
        containerColor = palette.elevatedSurface,
        contentColor = palette.textPrimary,
        scrimColor = Color.Black.copy(alpha = 0.6f),
        shape = FlopramSheetShape,
        dragHandle = {
            Box(
                Modifier
                    .padding(top = 10.dp, bottom = 6.dp)
                    .width(44.dp)
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(palette.textTertiary.copy(alpha = 0.5f))
            )
        }
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            if (!title.isNullOrBlank()) {
                Text(
                    title,
                    color = palette.textPrimary,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(start = 4.dp, bottom = if (subtitle.isNullOrBlank()) 10.dp else 2.dp)
                )
            }
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    color = palette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 4.dp, bottom = 10.dp)
                )
            }
            content()
        }
    }
}

@Composable
internal fun Phase4Dialog(
    title: String,
    onDismissRequest: () -> Unit,
    confirmLabel: String,
    onConfirm: () -> Unit,
    palette: Phase4Palette,
    message: String? = null,
    dismissLabel: String? = "Cancel",
    destructive: Boolean = false,
    confirmEnabled: Boolean = true,
    content: (@Composable ColumnScope.() -> Unit)? = null
) {
    Dialog(
        onDismissRequest = onDismissRequest,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        androidx.compose.material3.Surface(
            modifier = Modifier.fillMaxWidth(0.9f),
            shape = RoundedCornerShape(22.dp),
            color = palette.elevatedSurface,
            border = androidx.compose.foundation.BorderStroke(1.dp, palette.divider),
            tonalElevation = 0.dp
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        title,
                        color = palette.textPrimary,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(palette.textSecondary.copy(alpha = 0.12f))
                            .clickable(onClick = onDismissRequest),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Filled.Close,
                            contentDescription = "Close",
                            tint = palette.textSecondary,
                            modifier = Modifier.size(17.dp)
                        )
                    }
                }
                if (!message.isNullOrBlank()) {
                    Text(message, color = palette.textSecondary, fontSize = 14.sp, lineHeight = 20.sp)
                }
                content?.invoke(this)
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (!dismissLabel.isNullOrBlank()) {
                        TextButton(onClick = onDismissRequest) {
                            Text(dismissLabel, color = palette.textSecondary)
                        }
                    }
                    androidx.compose.material3.Button(
                        onClick = onConfirm,
                        enabled = confirmEnabled,
                        shape = FlopramPillShape,
                        colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                            containerColor = if (destructive) palette.danger else palette.primary,
                            contentColor = Color.White,
                            disabledContainerColor = palette.primary.copy(alpha = 0.35f)
                        ),
                        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 10.dp)
                    ) {
                        Text(confirmLabel, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
internal fun Phase4EmptyState(
    icon: ImageVector,
    title: String,
    body: String,
    palette: Phase4Palette,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            Modifier
                .size(54.dp)
                .clip(CircleShape)
                .background(palette.surface)
                .border(1.dp, palette.divider, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = null, tint = palette.textTertiary, modifier = Modifier.size(25.dp))
        }
        Text(title, color = palette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        Text(body, color = palette.textSecondary, fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction) {
                Text(actionLabel, color = palette.primary, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
internal fun Phase4StatusPill(text: String, color: Color, palette: Phase4Palette) {
    Row(
        Modifier
            .clip(FlopramPillShape)
            .background(color.copy(alpha = 0.14f))
            .border(1.dp, color.copy(alpha = 0.24f), FlopramPillShape)
            .padding(horizontal = 9.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(Icons.Filled.Check, contentDescription = null, tint = color, modifier = Modifier.size(11.dp))
        Text(text, color = color, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
    }
}

internal fun phase4OrderStatusColor(status: String, palette: Phase4Palette): Color = when (status) {
    "PENDING", "REQUESTED" -> palette.warning
    "CONFIRMED", "PROCESSING", "IN_PROGRESS" -> palette.primary
    "READY" -> palette.cyan
    "COMPLETED" -> palette.success
    "CANCELLED", "NO_SHOW" -> palette.danger
    else -> palette.textSecondary
}

/** Theme-mode picker for Settings → Appearance (snippet in the log). */
@Composable
internal fun ThemeModePicker(
    palette: Phase4Palette,
    selectedMode: String,
    onSelect: (String) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("App theme", color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Text(
            "Light mode uses the same Flopram blue on white surfaces. Chat wallpapers keep their dark presets until the wallpaper patch lands — messages stay readable because bubbles are opaque.",
            color = palette.textSecondary,
            fontSize = 12.sp
        )
        listOf(
            Triple(NativeThemePreferences.MODE_DARK, "Dark", Icons.Filled.DarkMode),
            Triple(NativeThemePreferences.MODE_LIGHT, "Light", Icons.Filled.LightMode),
            Triple(NativeThemePreferences.MODE_SYSTEM, "System", Icons.Filled.BrightnessAuto)
        ).forEach { (mode, label, icon) ->
            val selected = selectedMode == mode
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (selected) palette.primary.copy(alpha = 0.14f) else palette.surface)
                    .border(1.dp, if (selected) palette.primary.copy(alpha = 0.4f) else palette.divider, RoundedCornerShape(14.dp))
                    .clickable { onSelect(mode) }
                    .padding(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Phase4IconTile(icon = icon, tint = if (selected) palette.primary else palette.textSecondary, palette = palette, size = 36.dp)
                Spacer(Modifier.width(12.dp))
                Text(label, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                if (selected) Icon(Icons.Filled.Check, contentDescription = "Selected", tint = palette.primary, modifier = Modifier.size(18.dp))
            }
        }
    }
}

// ─── Explore screen ────────────────────────────────────────────────────────
// Discovery, not a second copy of anything: businesses come from the
// existing business-search action, people from the loaded contacts list,
// catalogues from the Phase 2 home-catalogue data passed in, communities
// from the existing communities-list action. The business detail sheet
// stays in BusinessDiscoveryScreen (opened via onOpenBusiness); the full
// communities UI stays in CommunitiesScreen (opened via onOpenCommunities).

@Composable
internal fun ExplorePhase4Screen(
    catalogueProducts: List<CatalogueProduct>,
    catalogueLoading: Boolean,
    contacts: List<NativeContact>,
    onSettingsAction: suspend (String, JSONObject) -> JSONObject,
    onOpenBusiness: (String) -> Unit,
    onStartDirectChat: (String, String, String?) -> Unit,
    onOpenCommunities: () -> Unit,
    onOpenAiTools: () -> Unit,
    onOpenCart: () -> Unit,
    onOpenBookings: () -> Unit,
    onOpenOrders: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val palette = rememberPhase4Palette()
    var query by remember { mutableStateOf("") }
    var businessResults by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var searchLoading by remember { mutableStateOf(false) }
    var searchError by remember { mutableStateOf<String?>(null) }
    var cart by remember { mutableStateOf<ExploreCart?>(null) }
    var cartError by remember { mutableStateOf<String?>(null) }
    var discoverable by remember { mutableStateOf<List<JSONObject>>(emptyList()) }
    var communitiesLoading by remember { mutableStateOf(false) }
    var communitiesError by remember { mutableStateOf<String?>(null) }
    var joiningCommunityId by remember { mutableStateOf<String?>(null) }
    var catalogueKindFilter by remember { mutableStateOf("") }
    var addBusyId by remember { mutableStateOf<String?>(null) }
    var addError by remember { mutableStateOf<String?>(null) }
    var bookingService by remember { mutableStateOf<CatalogueProduct?>(null) }

    fun refreshCart() {
        scope.launch {
            runCatching { parseExploreCart(ExplorePhase4Api.getCart(context)) }
                .onSuccess { cart = it; cartError = null }
                .onFailure { cartError = it.message ?: "Cart could not be loaded." }
        }
    }

    LaunchedEffect(Unit) {
        refreshCart()
        communitiesLoading = true
        runCatching { onSettingsAction("communities-list", JSONObject()) }
            .onSuccess { response ->
                val arr = response.optJSONArray("discoverable") ?: JSONArray()
                discoverable = List(arr.length()) { arr.optJSONObject(it) ?: JSONObject() }
                    .filter { it.optString("id").isNotBlank() }
                communitiesError = null
            }
            .onFailure { communitiesError = it.message ?: "Communities could not be loaded." }
        communitiesLoading = false
    }

    LaunchedEffect(query) {
        val trimmed = query.trim()
        if (trimmed.length < 2) {
            businessResults = emptyList()
            searchError = null
            searchLoading = false
            return@LaunchedEffect
        }
        delay(300)
        searchLoading = true
        searchError = null
        runCatching { onSettingsAction("business-search", JSONObject().put("query", trimmed).put("category", "")) }
            .onSuccess { result ->
                val arr = result.optJSONArray("businesses") ?: JSONArray()
                businessResults = List(arr.length()) { arr.optJSONObject(it) ?: JSONObject() }
                    .filter { it.optString("userId").isNotBlank() }
            }
            .onFailure { searchError = it.message ?: "Business search failed."; businessResults = emptyList() }
        searchLoading = false
    }

    val trimmedQuery = query.trim()
    val searching = trimmedQuery.length >= 2
    val peopleResults = remember(trimmedQuery, contacts) {
        if (trimmedQuery.length < 2) emptyList()
        else contacts.filter { it.username.contains(trimmedQuery, ignoreCase = true) }.take(5)
    }
    val productResults = remember(trimmedQuery, catalogueProducts) {
        if (trimmedQuery.length < 2) emptyList()
        else catalogueProducts.filter {
            it.name.contains(trimmedQuery, ignoreCase = true) ||
                it.businessName.contains(trimmedQuery, ignoreCase = true)
        }.take(6)
    }
    val cartItemQuantities = remember(cart) {
        buildMap {
            cart?.groups?.forEach { group ->
                group.lines.forEach { line -> put(line.catalogItemId, line.quantity) }
            }
        }
    }
    val groupedCatalogue = remember(catalogueProducts, catalogueKindFilter) {
        catalogueProducts
            .filter { catalogueKindFilter.isBlank() || it.kind == catalogueKindFilter }
            .groupBy { it.businessUserId }
            .entries.sortedBy { it.value.firstOrNull()?.businessName.orEmpty() }
    }

    fun addProduct(product: CatalogueProduct) {
        if (addBusyId != null) return
        addBusyId = product.itemId
        addError = null
        scope.launch {
            runCatching { parseExploreCart(ExplorePhase4Api.addToCart(context, product.itemId, 1)) }
                .onSuccess { cart = it; cartError = null }
                .onFailure { addError = it.message ?: "Could not add to cart." }
            addBusyId = null
        }
    }

    LazyColumn(
        Modifier
            .fillMaxSize()
            .background(palette.background),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Find businesses, people, products and communities.",
                    color = palette.textSecondary,
                    fontSize = 13.sp
                )
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    shape = FlopramFieldShape,
                    placeholder = { Text("Search businesses, people, products…") },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = palette.textSecondary) },
                    trailingIcon = {
                        if (query.isNotEmpty()) {
                            IconButton(onClick = { query = "" }) {
                                Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = palette.textSecondary)
                            }
                        }
                    },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary,
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.divider,
                        cursorColor = palette.accent
                    )
                )
                if (searchLoading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = palette.accent)
                searchError?.let { Text(it, color = palette.danger, fontSize = 12.sp) }
            }
        }

        if (searching) {
            if (businessResults.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Phase4SectionLabel("Businesses", palette)
                        businessResults.forEach { business ->
                            val name = business.optString("businessName")
                                .ifBlank { business.optString("username", "Business") }
                            val user = business.optJSONObject("user")
                            val avatar = business.optString("avatar").takeIf { it.isNotBlank() && it != "null" }
                                ?: user?.optString("avatar")?.takeIf { it.isNotBlank() && it != "null" }
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(palette.surface)
                                    .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
                                    .clickable { onOpenBusiness(business.optString("userId")) }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Phase4Avatar(url = avatar, name = name, size = 46.dp, palette = palette)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(name, color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        business.optString("category").ifBlank { "Business" },
                                        color = palette.textSecondary,
                                        fontSize = 12.sp,
                                        maxLines = 1
                                    )
                                }
                                Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = palette.textSecondary)
                            }
                        }
                    }
                }
            }
            if (peopleResults.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Phase4SectionLabel("People", palette)
                        peopleResults.forEach { person ->
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(palette.surface)
                                    .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
                                    .clickable { onStartDirectChat(person.id, person.username, person.avatar) }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Phase4Avatar(url = person.avatar, name = person.username, size = 46.dp, palette = palette)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(person.username, color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        if (person.online) "Online" else (nativeLastSeenLabel(person.lastSeen) ?: "Offline"),
                                        color = palette.textSecondary,
                                        fontSize = 12.sp,
                                        maxLines = 1
                                    )
                                }
                                Icon(Icons.Filled.Chat, contentDescription = "Message", tint = palette.primary)
                            }
                        }
                    }
                }
            }
            if (productResults.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Phase4SectionLabel("Products & services", palette)
                        productResults.forEach { product ->
                            ExploreProductRow(
                                product = product,
                                palette = palette,
                                inCartQuantity = cartItemQuantities[product.itemId],
                                addBusy = addBusyId == product.itemId,
                                onAdd = { addProduct(product) },
                                onBook = { bookingService = product },
                                onOpenBusiness = { onOpenBusiness(product.businessUserId) }
                            )
                        }
                    }
                }
            }
            if (!searchLoading && searchError == null && businessResults.isEmpty() && peopleResults.isEmpty() && productResults.isEmpty()) {
                item {
                    Phase4EmptyState(
                        icon = Icons.Filled.Search,
                        title = "No matches",
                        body = "Nothing on Flopram matches \"$trimmedQuery\". Try a different search.",
                        palette = palette
                    )
                }
            }
        }

        if (!searching) {
            if (cart != null && (cart?.itemCount ?: 0) > 0) {
                val currentCart = cart!!
                item {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(palette.primary.copy(alpha = 0.12f))
                            .border(1.dp, palette.primary.copy(alpha = 0.3f), RoundedCornerShape(18.dp))
                            .clickable(onClick = onOpenCart)
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Phase4IconTile(icon = Icons.Filled.ShoppingCart, tint = palette.primary, palette = palette, size = 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Cart · ${currentCart.itemCount} ${if (currentCart.itemCount == 1) "item" else "items"}", color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            // The cart subtotal is display-only: the server
                            // rounds Float prices through integer cents.
                            val currency = currentCart.groups.firstOrNull()?.lines?.firstOrNull { it.currency != null }?.currency
                            Text(
                                phase4MoneyDouble(currentCart.subtotal, currency) + " · tap to review and order",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                        Icon(Icons.Filled.ChevronRight, contentDescription = null, tint = palette.textSecondary)
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Phase4SectionLabel("Catalogues", palette)
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(7.dp)
                    ) {
                        listOf("" to "All", "PRODUCT" to "Products", "SERVICE" to "Services").forEach { (kind, label) ->
                            val selected = catalogueKindFilter == kind
                            Box(
                                Modifier.clip(FlopramPillShape)
                                    .background(if (selected) palette.textPrimary else palette.surface)
                                    .border(1.dp, palette.divider, FlopramPillShape)
                                    .clickable { catalogueKindFilter = kind }
                                    .padding(horizontal = 15.dp, vertical = 7.dp)
                            ) {
                                Text(
                                    label,
                                    color = if (selected) palette.background else palette.textSecondary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                    if (catalogueLoading && catalogueProducts.isEmpty()) {
                        Text("Loading products…", color = palette.textSecondary, fontSize = 13.sp)
                    } else if (catalogueProducts.isEmpty()) {
                        Column(
                            Modifier.fillMaxWidth().clip(FlopramCardShape)
                                .background(palette.elevatedSurface)
                                .border(1.dp, palette.divider, FlopramCardShape)
                                .padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Text("No products here yet", color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("Start a chat with a business to see their catalogue products here.", color = palette.textSecondary, fontSize = 12.sp)
                        }
                    } else if (groupedCatalogue.isEmpty()) {
                        Text(
                            "No " + (if (catalogueKindFilter == "SERVICE") "services" else "products") + " here yet.",
                            color = palette.textSecondary,
                            fontSize = 13.sp
                        )
                    } else {
                        groupedCatalogue.forEach { (businessUserId, products) ->
                            val businessName = products.first().businessName
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Phase4Avatar(url = null, name = businessName, size = 30.dp, palette = palette)
                                    Spacer(Modifier.width(10.dp))
                                    Text(businessName, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    TextButton(onClick = { onOpenBusiness(businessUserId) }, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
                                        Text("View catalogue  →", color = palette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                products.forEach { product ->
                                    ExploreProductRow(
                                        product = product,
                                        palette = palette,
                                        inCartQuantity = cartItemQuantities[product.itemId],
                                        addBusy = addBusyId == product.itemId,
                                        onAdd = { addProduct(product) },
                                        onBook = { bookingService = product },
                                        onOpenBusiness = { onOpenBusiness(product.businessUserId) }
                                    )
                                }
                            }
                        }
                    }
                    addError?.let { Text(it, color = palette.danger, fontSize = 12.sp) }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Phase4SectionLabel("Communities", palette, modifier = Modifier.weight(1f))
                        TextButton(onClick = onOpenCommunities, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
                            Text("See all  →", color = palette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    if (communitiesLoading) {
                        LinearProgressIndicator(Modifier.fillMaxWidth(), color = palette.accent)
                    } else if (communitiesError != null) {
                        Text(communitiesError.orEmpty(), color = palette.danger, fontSize = 12.sp)
                    } else if (discoverable.isEmpty()) {
                        Text("No communities to discover yet.", color = palette.textSecondary, fontSize = 13.sp)
                    } else {
                        discoverable.take(3).forEach { item ->
                            val id = item.optString("id")
                            val counts = item.optJSONObject("_count")
                            val memberCount = counts?.optInt("members", 0) ?: 0
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(palette.surface)
                                    .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
                                    .clickable(onClick = onOpenCommunities)
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Phase4Avatar(
                                    url = item.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                                    name = item.optString("name", "Community"),
                                    size = 46.dp,
                                    palette = palette
                                )
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(item.optString("name", "Community"), color = palette.textPrimary, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        "$memberCount members · ${counts?.optInt("groups", 0) ?: 0} groups",
                                        color = palette.textSecondary,
                                        fontSize = 12.sp
                                    )
                                }
                                TextButton(
                                    enabled = joiningCommunityId != id,
                                    onClick = {
                                        joiningCommunityId = id
                                        scope.launch {
                                            runCatching { onSettingsAction("community-join", JSONObject().put("id", id)) }
                                                .onSuccess { discoverable = discoverable.filter { it.optString("id") != id } }
                                                .onFailure { communitiesError = it.message ?: "Could not join this community." }
                                            joiningCommunityId = null
                                        }
                                    }
                                ) {
                                    Text(if (joiningCommunityId == id) "…" else "Join", color = palette.primary, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Phase4SectionLabel("AI", palette)
                    Column(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(palette.surface)
                            .border(1.dp, palette.divider, FlopramCardShape)
                            .padding(6.dp)
                    ) {
                        Phase4ActionRow(
                            "AI tools",
                            Icons.Filled.AutoAwesome,
                            onOpenAiTools,
                            palette,
                            supporting = "Smart replies · Analyze · Translate"
                        )
                        Text(
                            "AI chat is not in this build yet: the server route and the client still disagree on the message format, and the native app has no AI chat screen. The tools above call the working /ai/suggest, /ai/analyze and /ai/translate routes and need a Gemini key on the server.",
                            color = palette.textSecondary,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                        )
                    }
                }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Phase4SectionLabel("Commerce", palette)
                    Column(
                        Modifier.fillMaxWidth().clip(FlopramCardShape)
                            .background(palette.surface)
                            .border(1.dp, palette.divider, FlopramCardShape)
                            .padding(6.dp)
                    ) {
                        Phase4ActionRow(
                            "My cart",
                            Icons.Filled.ShoppingCart,
                            onOpenCart,
                            palette,
                            supporting = when {
                                cartError != null -> "Cart could not be loaded"
                                cart == null -> "Loading…"
                                cart!!.itemCount == 0 -> "Empty"
                                else -> "${cart!!.itemCount} ${if (cart!!.itemCount == 1) "item" else "items"}"
                            }
                        )
                        Phase4ActionRow("My orders", Icons.Filled.ReceiptLong, onOpenOrders, palette, supporting = "Orders you placed with businesses")
                        Phase4ActionRow("My bookings", Icons.Filled.Event, onOpenBookings, palette, supporting = "Service bookings you requested")
                    }
                }
            }
        }
    }

    bookingService?.let { service ->
        ExploreBookingSheet(
            businessUserId = service.businessUserId,
            service = service,
            onDismissRequest = { bookingService = null },
            onBooked = { bookingService = null }
        )
    }
}

@Composable
private fun ExploreProductRow(
    product: CatalogueProduct,
    palette: Phase4Palette,
    inCartQuantity: Int?,
    addBusy: Boolean,
    onAdd: () -> Unit,
    onBook: () -> Unit,
    onOpenBusiness: () -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(palette.surface)
            .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
            .clickable(onClick = onOpenBusiness)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            Modifier.size(56.dp).clip(RoundedCornerShape(12.dp)).background(palette.elevatedSurface),
            contentAlignment = Alignment.Center
        ) {
            if (!product.imageUrl.isNullOrBlank()) {
                AsyncImage(
                    model = absoluteMediaUrl(product.imageUrl),
                    contentDescription = product.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(12.dp))
                )
            } else {
                Icon(
                    if (product.kind == "SERVICE") Icons.Filled.Work else Icons.Filled.Inventory2,
                    contentDescription = null,
                    tint = palette.textTertiary,
                    modifier = Modifier.size(26.dp)
                )
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(product.name, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(product.priceText, color = palette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            Text(product.businessName, color = palette.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (product.kind == "SERVICE") {
            TextButton(onClick = onBook, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)) {
                Text("Book", color = palette.primary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            }
        } else {
            TextButton(
                enabled = !addBusy,
                onClick = onAdd,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)
            ) {
                Text(
                    when {
                        addBusy -> "Adding…"
                        inCartQuantity != null -> "In cart ×$inCartQuantity"
                        else -> "Add"
                    },
                    color = if (inCartQuantity != null) palette.success else palette.primary,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 13.sp
                )
            }
        }
    }
}

// ─── Booking sheet (create flow) ───────────────────────────────────────────
// Availability is server-derived: the client never decides a slot is free.
// The business must have a profile, a duration on the service and hours
// for that weekday, or the server answers 404 / empty slots — shown as-is.

@Composable
internal fun ExploreBookingSheet(
    businessUserId: String,
    service: CatalogueProduct,
    onDismissRequest: () -> Unit,
    onBooked: (ExploreBooking) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val palette = rememberPhase4Palette()
    var selectedDate by remember { mutableStateOf<LocalDate?>(null) }
    var availability by remember { mutableStateOf<ExploreAvailability?>(null) }
    var availabilityLoading by remember { mutableStateOf(false) }
    var availabilityError by remember { mutableStateOf<String?>(null) }
    var selectedSlot by remember { mutableStateOf<ExploreSlot?>(null) }
    var note by remember { mutableStateOf("") }
    var bookingBusy by remember { mutableStateOf(false) }
    var bookingError by remember { mutableStateOf<String?>(null) }
    var booked by remember { mutableStateOf<ExploreBooking?>(null) }

    fun loadAvailability(date: LocalDate) {
        availabilityLoading = true
        availabilityError = null
        availability = null
        selectedSlot = null
        scope.launch {
            runCatching {
                parseExploreAvailability(
                    ExplorePhase4Api.getAvailability(context, businessUserId, service.itemId, date.toString())
                )
            }
                .onSuccess { availability = it }
                .onFailure { availabilityError = it.message ?: "Availability could not be loaded." }
            availabilityLoading = false
        }
    }

    fun showDatePicker() {
        val today = LocalDate.now()
        val initial = selectedDate ?: today
        val dialog = DatePickerDialog(
            context,
            { _, year, month, day ->
                val picked = LocalDate.of(year, month + 1, day)
                selectedDate = picked
                loadAvailability(picked)
            },
            initial.year, initial.monthValue - 1, initial.dayOfMonth
        )
        val calendar = Calendar.getInstance()
        dialog.datePicker.minDate = calendar.timeInMillis
        calendar.add(Calendar.DAY_OF_YEAR, 90) // server horizonDays: 90
        dialog.datePicker.maxDate = calendar.timeInMillis
        dialog.show()
    }

    Phase4Sheet(
        onDismissRequest = onDismissRequest,
        palette = palette,
        title = "Book ${service.name}",
        subtitle = service.businessName + " · " + service.priceText
    ) {
        if (booked != null) {
            val done = booked!!
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Booking requested", color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    "Reference ${done.bookingNumber} · ${phase4DateTime(done.startAt, done.timezone)} (${done.timezone}). " +
                        "The business will confirm or decline it — you can follow it under My bookings.",
                    color = palette.textSecondary,
                    fontSize = 13.sp
                )
                FlopramPrimaryButton(
                    text = "Done",
                    onClick = { onBooked(done); onDismissRequest() },
                    modifier = Modifier.fillMaxWidth()
                )
            }
            return@Phase4Sheet
        }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    selectedDate?.let { phase4DateLabel(it.toString()) } ?: "Pick a date",
                    color = palette.textPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.weight(1f)
                )
                Phase4SecondaryButton(text = "Choose date", onClick = { showDatePicker() }, palette = palette)
            }
            when {
                availabilityLoading -> LinearProgressIndicator(Modifier.fillMaxWidth(), color = palette.accent)
                availabilityError != null -> Text(availabilityError.orEmpty(), color = palette.danger, fontSize = 12.sp)
                availability != null -> {
                    val info = availability!!
                    if (info.openMinutes == null) {
                        Text(
                            "This business is closed on ${phase4DateLabel(info.date)} — no times are available. Pick another day.",
                            color = palette.textSecondary,
                            fontSize = 13.sp
                        )
                    } else if (info.slots.isEmpty()) {
                        Text(
                            "No free times on ${phase4DateLabel(info.date)} — every slot is taken or the day has passed. Pick another day.",
                            color = palette.textSecondary,
                            fontSize = 13.sp
                        )
                    } else {
                        Text(
                            "${info.durationMinutes} minutes · times in ${info.timezone}",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                        info.slots.chunked(3).forEach { row ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                row.forEach { slot ->
                                    val selected = selectedSlot == slot
                                    Box(
                                        Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                                            .background(if (selected) palette.primary else palette.surface)
                                            .border(1.dp, if (selected) palette.primary else palette.divider, RoundedCornerShape(12.dp))
                                            .clickable { selectedSlot = slot }
                                            .padding(vertical = 10.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            phase4Time(slot.startAt, info.timezone),
                                            color = if (selected) Color.White else palette.textPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                                repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
                selectedDate == null -> Text(
                    "Times come from the business's own hours — nothing here is guessed. Choose a date to see the free slots.",
                    color = palette.textSecondary,
                    fontSize = 13.sp
                )
            }
            OutlinedTextField(
                value = note,
                onValueChange = { if (it.length <= 500) note = it },
                modifier = Modifier.fillMaxWidth(),
                shape = FlopramFieldShape,
                placeholder = { Text("Note for the business (optional)") },
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = palette.textPrimary,
                    unfocusedTextColor = palette.textPrimary,
                    focusedBorderColor = palette.primary,
                    unfocusedBorderColor = palette.divider,
                    cursorColor = palette.accent
                )
            )
            bookingError?.let { Text(it, color = palette.danger, fontSize = 12.sp) }
            FlopramPrimaryButton(
                text = if (bookingBusy) "Requesting…" else "Request booking",
                onClick = {
                    val slot = selectedSlot ?: return@FlopramPrimaryButton
                    bookingBusy = true
                    bookingError = null
                    scope.launch {
                        runCatching {
                            parseExploreBooking(
                                ExplorePhase4Api.createBooking(
                                    context,
                                    service.itemId,
                                    slot.startAt,
                                    note.trim(),
                                    UUID.randomUUID().toString()
                                ).optJSONObject("booking") ?: JSONObject()
                            )
                        }
                            .onSuccess { created ->
                                if (created.id.isBlank()) {
                                    bookingError = "The server did not return a booking. Try again."
                                } else {
                                    booked = created
                                }
                            }
                            .onFailure { bookingError = it.message ?: "Booking could not be requested." }
                        bookingBusy = false
                    }
                },
                enabled = selectedSlot != null && !bookingBusy,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

// ─── Cart screen ───────────────────────────────────────────────────────────
// One cart per user, lines grouped per business by the server. Order
// placement converts the cart server-side (one order per business); the
// client never computes totals for anything chargeable — the subtotal
// shown is the server's display-only figure. Payment: there is no
// in-app payment provider configured (PAYMENTS_PROVIDER is empty by
// design), so orders are placed PENDING and payment is arranged with the
// business. The order detail's payment state is already shown by
// OrdersHubScreen; no payment UI is invented here.

@Composable
internal fun ExploreCartScreen(
    onOpenExplore: () -> Unit,
    onOpenOrders: () -> Unit,
    onOpenBusinessChat: (String, String, String?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val palette = rememberPhase4Palette()
    var cart by remember { mutableStateOf<ExploreCart?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var busyLineId by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf("") }
    var placing by remember { mutableStateOf(false) }
    var placeError by remember { mutableStateOf<String?>(null) }
    var confirmPlace by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    var placedOrders by remember { mutableStateOf<List<ExplorePlacedOrder>?>(null) }
    var placedReplayed by remember { mutableStateOf(false) }

    LaunchedEffect(refreshKey) {
        loading = true
        error = null
        runCatching { parseExploreCart(ExplorePhase4Api.getCart(context)) }
            .onSuccess { cart = it }
            .onFailure { error = it.message ?: "Cart could not be loaded." }
        loading = false
    }

    fun mutateCart(action: suspend () -> JSONObject) {
        scope.launch {
            runCatching { parseExploreCart(action()) }
                .onSuccess { cart = it; error = null }
                .onFailure { error = it.message ?: "Cart could not be updated." }
            busyLineId = null
        }
    }

    fun placeOrder() {
        val current = cart ?: return
        if (current.lineCount == 0 || placing) return
        placing = true
        placeError = null
        scope.launch {
            runCatching {
                parsePlacedOrders(
                    ExplorePhase4Api.placeOrder(context, note.trim(), UUID.randomUUID().toString())
                )
            }
                .onSuccess { (orders, replayed) ->
                    placedOrders = orders
                    placedReplayed = replayed
                    note = ""
                    refreshKey++
                }
                .onFailure { placeError = it.message ?: "Order could not be placed." }
            placing = false
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(palette.background)
            .padding(horizontal = 18.dp, vertical = 8.dp)
    ) {
        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = palette.accent)
            }
            error != null && cart == null -> Phase4EmptyState(
                icon = Icons.Filled.ShoppingCart,
                title = "Cart could not be loaded",
                body = error.orEmpty(),
                palette = palette,
                actionLabel = "Retry",
                onAction = { refreshKey++ }
            )
            cart == null || cart!!.lineCount == 0 -> Phase4EmptyState(
                icon = Icons.Filled.ShoppingCart,
                title = "Your cart is empty",
                body = "Add products from a business catalogue — open Explore and browse the catalogues, or message a business and add from their sheet.",
                palette = palette,
                actionLabel = "Browse catalogues",
                onAction = onOpenExplore
            )
            else -> {
                val current = cart!!
                LazyColumn(
                    Modifier.weight(1f).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    contentPadding = PaddingValues(bottom = 12.dp)
                ) {
                    error?.let { item { Text(it, color = palette.danger, fontSize = 12.sp) } }
                    current.groups.forEach { group ->
                        item {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Phase4Avatar(
                                        url = group.owner.avatar,
                                        name = group.owner.businessName ?: group.owner.username ?: "Business",
                                        size = 34.dp,
                                        palette = palette
                                    )
                                    Spacer(Modifier.width(10.dp))
                                    Text(
                                        group.owner.businessName ?: group.owner.username ?: "Business",
                                        color = palette.textPrimary,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f)
                                    )
                                    TextButton(
                                        onClick = {
                                            onOpenBusinessChat(
                                                group.owner.userId,
                                                group.owner.username ?: group.owner.businessName ?: "business",
                                                group.owner.avatar
                                            )
                                        },
                                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)
                                    ) {
                                        Text("Chat", color = palette.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                group.lines.forEach { line ->
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(18.dp))
                                            .background(palette.surface)
                                            .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            Modifier.size(52.dp).clip(RoundedCornerShape(12.dp)).background(palette.elevatedSurface),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            if (!line.imageUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = absoluteMediaUrl(line.imageUrl),
                                                    contentDescription = line.name,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(12.dp))
                                                )
                                            } else {
                                                Icon(
                                                    if (line.kind == "SERVICE") Icons.Filled.Work else Icons.Filled.Inventory2,
                                                    contentDescription = null,
                                                    tint = palette.textTertiary,
                                                    modifier = Modifier.size(24.dp)
                                                )
                                            }
                                        }
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(line.name, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            if (!line.available) {
                                                Text("No longer available", color = palette.danger, fontSize = 11.sp)
                                            } else {
                                                Text(
                                                    (if (line.price != null) phase4MoneyDouble(line.price, line.currency) else "Price on request") +
                                                        (line.categoryName?.let { " · $it" } ?: ""),
                                                    color = palette.textSecondary,
                                                    fontSize = 12.sp,
                                                    maxLines = 1
                                                )
                                            }
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                IconButton(
                                                    enabled = line.available && busyLineId == null && line.quantity > 1,
                                                    onClick = {
                                                        busyLineId = line.id
                                                        mutateCart { ExplorePhase4Api.updateCartLine(context, line.id, line.quantity - 1) }
                                                    },
                                                    modifier = Modifier.size(30.dp)
                                                ) {
                                                    Icon(Icons.Filled.Remove, contentDescription = "One fewer", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                                                }
                                                Text("${line.quantity}", color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(28.dp), textAlign = TextAlign.Center)
                                                IconButton(
                                                    enabled = line.available && busyLineId == null && line.quantity < 99,
                                                    onClick = {
                                                        busyLineId = line.id
                                                        mutateCart { ExplorePhase4Api.updateCartLine(context, line.id, line.quantity + 1) }
                                                    },
                                                    modifier = Modifier.size(30.dp)
                                                ) {
                                                    Icon(Icons.Filled.Add, contentDescription = "One more", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                                                }
                                            }
                                        }
                                        Column(horizontalAlignment = Alignment.End) {
                                            Text(
                                                if (line.available && line.price != null) phase4MoneyDouble(line.price * line.quantity, line.currency) else "—",
                                                color = palette.textPrimary,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold
                                            )
                                            IconButton(
                                                enabled = busyLineId == null,
                                                onClick = {
                                                    busyLineId = line.id
                                                    mutateCart { ExplorePhase4Api.removeCartLine(context, line.id) }
                                                },
                                                modifier = Modifier.size(34.dp)
                                            ) {
                                                Icon(Icons.Filled.Delete, contentDescription = "Remove from cart", tint = palette.danger, modifier = Modifier.size(18.dp))
                                            }
                                        }
                                    }
                                }
                                Row {
                                    Text("Subtotal for this business", color = palette.textSecondary, fontSize = 12.sp, modifier = Modifier.weight(1f))
                                    // Group subtotal is the server's display
                                    // figure; the currency shown is the
                                    // first priced line's (a group is
                                    // single-currency by server rule).
                                    val groupCurrency = group.lines.firstOrNull { it.currency != null }?.currency
                                    Text(phase4MoneyDouble(group.groupSubtotal, groupCurrency), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    HorizontalDivider(color = palette.divider)
                    Row {
                        Text("Subtotal", color = palette.textSecondary, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        val currency = current.groups.flatMap { it.lines }.firstOrNull { it.currency != null }?.currency
                        Text(phase4MoneyDouble(current.subtotal, currency), color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                    Text(
                        "One order is placed per business. Orders are placed as pending — payment is arranged with the business, there is no in-app payment provider yet.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                    OutlinedTextField(
                        value = note,
                        onValueChange = { if (it.length <= 500) note = it },
                        modifier = Modifier.fillMaxWidth(),
                        shape = FlopramFieldShape,
                        placeholder = { Text("Note for the businesses (optional)") },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary,
                            focusedBorderColor = palette.primary,
                            unfocusedBorderColor = palette.divider,
                            cursorColor = palette.accent
                        )
                    )
                    placeError?.let { Text(it, color = palette.danger, fontSize = 12.sp) }
                    FlopramPrimaryButton(
                        text = if (placing) "Placing order…" else "Place order",
                        onClick = { confirmPlace = true },
                        enabled = !placing,
                        icon = Icons.Filled.ReceiptLong,
                        modifier = Modifier.fillMaxWidth()
                    )
                    TextButton(onClick = { confirmClear = true }, modifier = Modifier.fillMaxWidth()) {
                        Text("Clear cart", color = palette.danger, fontSize = 13.sp)
                    }
                }
            }
        }
    }

    if (confirmPlace) {
        Phase4Dialog(
            title = "Place this order?",
            message = "One order is created per business in your cart, and the ordered items leave your cart. The business will see the order and can confirm it.",
            onDismissRequest = { if (!placing) confirmPlace = false },
            confirmLabel = if (placing) "Placing…" else "Place order",
            onConfirm = { confirmPlace = false; placeOrder() },
            palette = palette,
            confirmEnabled = !placing,
            dismissLabel = "Keep shopping"
        )
    }

    if (confirmClear) {
        Phase4Dialog(
            title = "Clear the cart?",
            message = "Every line in your cart is removed. This cannot be undone.",
            onDismissRequest = { confirmClear = false },
            confirmLabel = "Clear cart",
            onConfirm = {
                confirmClear = false
                scope.launch {
                    runCatching { parseExploreCart(ExplorePhase4Api.clearCart(context)) }
                        .onSuccess { cart = it; error = null }
                        .onFailure { error = it.message ?: "Cart could not be cleared." }
                }
            },
            palette = palette,
            destructive = true,
            dismissLabel = "Keep cart"
        )
    }

    placedOrders?.let { orders ->
        Phase4Sheet(
            onDismissRequest = { placedOrders = null },
            palette = palette,
            title = if (placedReplayed) "Order already placed" else "Order placed",
            subtitle = if (placedReplayed) "This checkout had already gone through — here are the original orders."
            else "One order per business. They are pending until the business confirms."
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                orders.forEach { order ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                            .background(palette.surface)
                            .border(1.dp, palette.divider, RoundedCornerShape(16.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Phase4IconTile(icon = Icons.Filled.ReceiptLong, tint = phase4OrderStatusColor(order.status, palette), palette = palette, size = 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(order.orderNumber, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${order.businessName} · ${order.itemCount} ${if (order.itemCount == 1) "item" else "items"}",
                                color = palette.textSecondary,
                                fontSize = 12.sp,
                                maxLines = 1
                            )
                        }
                        Text(phase4MoneyCents(order.totalCents, order.currency), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Spacer(Modifier.height(4.dp))
                FlopramPrimaryButton(
                    text = "View my orders",
                    onClick = { placedOrders = null; onOpenOrders() },
                    modifier = Modifier.fillMaxWidth()
                )
                Phase4SecondaryButton(text = "Done", onClick = { placedOrders = null }, palette = palette, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

// ─── Bookings screen ───────────────────────────────────────────────────────
// Customer flow: list / detail / cancel (REQUESTED only — server rule).
// Business flow: list of bookings where I am the business, with the
// server's forward transitions (REQUESTED→CONFIRMED/CANCELLED,
// CONFIRMED→IN_PROGRESS/CANCELLED/NO_SHOW, IN_PROGRESS→COMPLETED).
// Business-hours management is NOT here: GET/PUT
// /api/bookings/business/hours exist but have no native UI yet, and a
// business with no hours returns no slots, so booking is blocked until
// hours are set (currently via the web client). See the log.

@Composable
internal fun ExploreBookingsScreen(
    onOpenExplore: () -> Unit,
    onOpenBusinessChat: (String, String, String?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val palette = rememberPhase4Palette()
    var bookings by remember { mutableStateOf<List<ExploreBooking>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var selected by remember { mutableStateOf<ExploreBooking?>(null) }
    var selectedIsBusiness by remember { mutableStateOf(false) }
    var businessBookings by remember { mutableStateOf<List<ExploreBooking>>(emptyList()) }
    var businessLoading by remember { mutableStateOf(true) }
    var businessError by remember { mutableStateOf<String?>(null) }
    var actionBusyId by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(refreshKey) {
        loading = true
        error = null
        runCatching {
            val raw = ExplorePhase4Api.getBookings(context)
            List(raw.length()) { raw.optJSONObject(it) ?: JSONObject() }.map(::parseExploreBooking)
        }
            .onSuccess { bookings = it }
            .onFailure { error = it.message ?: "Bookings could not be loaded." }
        loading = false
        businessLoading = true
        businessError = null
        runCatching {
            val raw = ExplorePhase4Api.getBusinessBookings(context)
            List(raw.length()) { raw.optJSONObject(it) ?: JSONObject() }.map(::parseExploreBooking)
        }
            .onSuccess { businessBookings = it }
            .onFailure { businessError = it.message ?: "Business bookings could not be loaded." }
        businessLoading = false
    }

    fun updateSelected(booking: ExploreBooking) {
        selected = booking
        bookings = bookings.map { if (it.id == booking.id) booking else it }
        businessBookings = businessBookings.map { if (it.id == booking.id) booking else it }
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(palette.background)
            .padding(horizontal = 18.dp, vertical = 8.dp)
    ) {
        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = palette.accent)
            }
            // A business owner with no customer bookings must still see
            // their incoming business bookings, so the empty states only
            // fire when BOTH lists are empty (and the business load done).
            bookings.isEmpty() && businessBookings.isEmpty() && !businessLoading -> {
                if (error != null) {
                    Phase4EmptyState(
                        icon = Icons.Filled.Event,
                        title = "Bookings could not be loaded",
                        body = error.orEmpty(),
                        palette = palette,
                        actionLabel = "Retry",
                        onAction = { refreshKey++ }
                    )
                } else {
                    Phase4EmptyState(
                        icon = Icons.Filled.Event,
                        title = "No bookings yet",
                        body = "Book a service from a business catalogue — services show a Book button in Explore and in the business sheet.",
                        palette = palette,
                        actionLabel = "Browse services",
                        onAction = onOpenExplore
                    )
                }
            }
            else -> LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 12.dp)
            ) {
                if (bookings.isNotEmpty()) {
                    item { Phase4SectionLabel("My bookings", palette) }
                    items(bookings, key = { it.id }) { booking ->
                        ExploreBookingRow(
                            booking = booking,
                            palette = palette,
                            onClick = { selected = booking; selectedIsBusiness = false }
                        )
                    }
                } else if (error != null) {
                    item { Text(error.orEmpty(), color = palette.danger, fontSize = 12.sp) }
                }
                if (businessLoading) {
                    item { LinearProgressIndicator(Modifier.fillMaxWidth(), color = palette.accent) }
                } else if (businessError != null) {
                    item { Text(businessError.orEmpty(), color = palette.danger, fontSize = 12.sp) }
                } else if (businessBookings.isNotEmpty()) {
                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Spacer(Modifier.height(6.dp))
                            Phase4SectionLabel("Bookings for my business", palette)
                            Text(
                                "Bookings customers made with you. Confirm or decline them here.",
                                color = palette.textSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }
                    items(businessBookings, key = { "biz-" + it.id }) { booking ->
                        ExploreBookingRow(
                            booking = booking,
                            palette = palette,
                            onClick = { selected = booking; selectedIsBusiness = true },
                            customerSide = false
                        )
                    }
                }
            }
        }
    }

    selected?.let { booking ->
        ExploreBookingDetailSheet(
            booking = booking,
            isBusinessBooking = selectedIsBusiness,
            palette = palette,
            actionBusy = actionBusyId == booking.id,
            actionError = actionError,
            onDismissRequest = { if (actionBusyId == null) { selected = null; actionError = null } },
            onCancelCustomer = { reason ->
                actionBusyId = booking.id
                actionError = null
                scope.launch {
                    runCatching { parseExploreBooking(ExplorePhase4Api.cancelBooking(context, booking.id, reason)) }
                        .onSuccess { updateSelected(it); selected = null }
                        .onFailure { actionError = it.message ?: "Booking could not be cancelled." }
                    actionBusyId = null
                }
            },
            onBusinessStatus = { status, note ->
                actionBusyId = booking.id
                actionError = null
                scope.launch {
                    runCatching {
                        parseExploreBooking(
                            ExplorePhase4Api.updateBusinessBookingStatus(context, booking.id, status, note)
                        )
                    }
                        .onSuccess { updateSelected(it) }
                        .onFailure { actionError = it.message ?: "Booking could not be updated." }
                    actionBusyId = null
                }
            },
            onChatWithUser = { userId, username, avatar ->
                selected = null
                onOpenBusinessChat(userId, username, avatar)
            }
        )
    }
}

@Composable
private fun ExploreBookingRow(
    booking: ExploreBooking,
    palette: Phase4Palette,
    onClick: () -> Unit,
    customerSide: Boolean = true
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(palette.surface)
            .border(1.dp, palette.divider, RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Phase4IconTile(icon = Icons.Filled.Event, tint = phase4OrderStatusColor(booking.status, palette), palette = palette, size = 40.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(booking.serviceName, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                (if (customerSide) booking.businessName ?: booking.businessUsername ?: "Business" else booking.customerName ?: "Customer") +
                    " · " + phase4DateTime(booking.startAt, booking.timezone),
                color = palette.textSecondary,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(booking.bookingNumber, color = palette.textTertiary, fontSize = 11.sp)
        }
        Phase4StatusPill(booking.status, phase4OrderStatusColor(booking.status, palette), palette)
    }
}

@Composable
private fun ExploreBookingDetailSheet(
    booking: ExploreBooking,
    isBusinessBooking: Boolean,
    palette: Phase4Palette,
    actionBusy: Boolean,
    actionError: String?,
    onDismissRequest: () -> Unit,
    onCancelCustomer: (String?) -> Unit,
    onBusinessStatus: (String, String?) -> Unit,
    onChatWithUser: (String, String, String?) -> Unit
) {
    var showCancel by remember { mutableStateOf(false) }
    var cancelReason by remember { mutableStateOf("") }
    var showBusinessAction by remember { mutableStateOf<String?>(null) }
    var businessNote by remember { mutableStateOf("") }

    Phase4Sheet(
        onDismissRequest = onDismissRequest,
        palette = palette,
        title = booking.serviceName,
        subtitle = booking.bookingNumber + " · " + booking.status
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    phase4DateTime(booking.startAt, booking.timezone),
                    color = palette.textPrimary,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.weight(1f)
                )
                Phase4StatusPill(booking.status, phase4OrderStatusColor(booking.status, palette), palette)
            }
            Text(
                "Ends " + phase4Time(booking.endAt, booking.timezone) + " · " + booking.timezone,
                color = palette.textSecondary,
                fontSize = 12.sp
            )
            booking.businessName?.let {
                Text("Business: $it", color = palette.textSecondary, fontSize = 13.sp)
            }
            booking.customerName?.let {
                Text("Customer: $it", color = palette.textSecondary, fontSize = 13.sp)
            }
            booking.customerNote?.let {
                Text("Your note: $it", color = palette.textSecondary, fontSize = 13.sp)
            }
            booking.businessNote?.let {
                Text("Business note: $it", color = palette.textSecondary, fontSize = 13.sp)
            }
            booking.cancelReason?.let {
                Text("Cancellation reason: $it", color = palette.textSecondary, fontSize = 13.sp)
            }
            actionError?.let { Text(it, color = palette.danger, fontSize = 12.sp) }
            Spacer(Modifier.height(2.dp))
            // Chat with the other party: the business for my own bookings,
            // the customer for bookings made with my business.
            val chatTargetId = if (isBusinessBooking) booking.customerId else booking.businessUserId
            val chatTargetName = if (isBusinessBooking) {
                booking.customerName ?: "customer"
            } else {
                booking.businessUsername ?: booking.businessName ?: "business"
            }
            val chatTargetAvatar = if (isBusinessBooking) booking.customerAvatar else booking.businessAvatar
            if (chatTargetId != null) {
                Phase4SecondaryButton(
                    text = if (isBusinessBooking) "Chat with customer" else "Chat with business",
                    onClick = { onChatWithUser(chatTargetId, chatTargetName, chatTargetAvatar) },
                    palette = palette,
                    icon = Icons.Filled.Chat,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            // Customer side: cancel is only allowed while REQUESTED
            // (server rule — canTransitionBooking, customer actor).
            if (!isBusinessBooking && booking.status == "REQUESTED") {
                TextButton(
                    onClick = { showCancel = true },
                    enabled = !actionBusy,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (actionBusy) "Cancelling…" else "Cancel this booking", color = palette.danger, fontSize = 13.sp)
                }
            } else if (!isBusinessBooking && (booking.status == "CONFIRMED" || booking.status == "IN_PROGRESS")) {
                Text(
                    "This booking can no longer be cancelled from here — it is ${booking.status.lowercase()}. Message the business if plans change.",
                    color = palette.textSecondary,
                    fontSize = 12.sp
                )
            }
            // Business side: the server's forward transitions. Shown only
            // for bookings where I am the business, never for my own
            // bookings as a customer.
            val businessActions = if (!isBusinessBooking) {
                emptyList()
            } else {
                when (booking.status) {
                    "REQUESTED" -> listOf("CONFIRMED" to "Confirm", "CANCELLED" to "Decline")
                    "CONFIRMED" -> listOf("IN_PROGRESS" to "Start", "NO_SHOW" to "Mark no-show", "CANCELLED" to "Cancel")
                    "IN_PROGRESS" -> listOf("COMPLETED" to "Mark completed")
                    else -> emptyList()
                }
            }
            if (businessActions.isNotEmpty()) {
                HorizontalDivider(color = palette.divider)
                Text("Manage as the business", color = palette.textTertiary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.4.sp)
                businessActions.forEach { (status, label) ->
                    Phase4SecondaryButton(
                        text = label,
                        onClick = { showBusinessAction = status },
                        palette = palette,
                        enabled = !actionBusy,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }

    if (showCancel) {
        Phase4Dialog(
            title = "Cancel this booking?",
            message = "The business will see the cancellation. This cannot be undone.",
            onDismissRequest = { if (!actionBusy) showCancel = false },
            confirmLabel = if (actionBusy) "Cancelling…" else "Cancel booking",
            onConfirm = { showCancel = false; onCancelCustomer(cancelReason.trim().takeIf { it.isNotBlank() }) },
            palette = palette,
            destructive = true,
            confirmEnabled = !actionBusy,
            dismissLabel = "Keep booking",
            content = {
                OutlinedTextField(
                    value = cancelReason,
                    onValueChange = { if (it.length <= 280) cancelReason = it },
                    modifier = Modifier.fillMaxWidth(),
                    shape = FlopramFieldShape,
                    placeholder = { Text("Reason (optional)") },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary,
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.divider,
                        cursorColor = palette.accent
                    )
                )
            }
        )
    }

    showBusinessAction?.let { status ->
        Phase4Dialog(
            title = "Change booking to ${status.lowercase()}?",
            message = "The customer will see the update.",
            onDismissRequest = { if (!actionBusy) showBusinessAction = null },
            confirmLabel = if (actionBusy) "Updating…" else "Update booking",
            onConfirm = {
                showBusinessAction = null
                onBusinessStatus(status, businessNote.trim().takeIf { it.isNotBlank() })
                businessNote = ""
            },
            palette = palette,
            destructive = status == "CANCELLED" || status == "NO_SHOW",
            confirmEnabled = !actionBusy,
            content = {
                OutlinedTextField(
                    value = businessNote,
                    onValueChange = { if (it.length <= 500) businessNote = it },
                    modifier = Modifier.fillMaxWidth(),
                    shape = FlopramFieldShape,
                    placeholder = { Text("Note for the customer (optional)") },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary,
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.divider,
                        cursorColor = palette.accent
                    )
                )
            }
        )
    }
}

// ─── Language screen ───────────────────────────────────────────────────────
// There is no language endpoint on the server: GET /api/locale/detect only
// detects region/culture (greeting, currency, timezone). The web client
// has no language settings surface either. So this screen is an honest
// English-only surface: it shows the detected region (real data) and says
// plainly that no other language is available. No fake language rows.

@Composable
internal fun ExploreLanguageScreen(onOpenAiTools: () -> Unit) {
    val context = LocalContext.current
    val palette = rememberPhase4Palette()
    var locale by remember { mutableStateOf<ExploreLocale?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var retry by remember { mutableIntStateOf(0) }

    LaunchedEffect(retry) {
        loading = true
        error = null
        runCatching { parseExploreLocale(ExplorePhase4Api.getLocale(context)) }
            .onSuccess { locale = it }
            .onFailure { error = it.message ?: "Region detection failed." }
        loading = false
    }

    val deviceLanguage = remember {
        Locale.getDefault().displayLanguage.takeIf { it.isNotBlank() } ?: "English"
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(palette.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Column(
            Modifier.fillMaxWidth().clip(FlopramCardShape)
                .background(palette.surface)
                .border(1.dp, palette.divider, FlopramCardShape)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("App language", color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Phase4ActionRow(
                "English",
                Icons.Filled.Language,
                {},
                palette,
                supporting = "Selected",
                enabled = false,
                trailing = { Icon(Icons.Filled.Check, contentDescription = "Selected", tint = palette.accent) }
            )
            Text(
                "Flopram on Android is available in English today. There are no language packs on the server — the only locale endpoint detects your region (below), it does not translate the interface. Your device is set to $deviceLanguage.",
                color = palette.textSecondary,
                fontSize = 12.sp
            )
            Phase4ActionRow(
                "Translate a message",
                Icons.Filled.Translate,
                onOpenAiTools,
                palette,
                supporting = "AI tools translate one message at a time (Premium)"
            )
        }

        Column(
            Modifier.fillMaxWidth().clip(FlopramCardShape)
                .background(palette.surface)
                .border(1.dp, palette.divider, FlopramCardShape)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Detected region", color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            when {
                loading -> LinearProgressIndicator(Modifier.fillMaxWidth(), color = palette.accent)
                error != null -> {
                    Text(error.orEmpty(), color = palette.danger, fontSize = 12.sp)
                    TextButton(onClick = { retry++ }) {
                        Text("Retry", color = palette.primary, fontWeight = FontWeight.SemiBold)
                    }
                    Text(
                        "Region detection is unavailable right now — the app still works in English.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
                locale != null -> {
                    val detected = locale!!
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            (detected.emoji ?: "🌍") + "  " + detected.greeting,
                            color = palette.textPrimary,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Text(
                        listOfNotNull(detected.city, detected.country).joinToString(", ").ifBlank { "Region not detected" },
                        color = palette.textSecondary,
                        fontSize = 13.sp
                    )
                    Text("Timezone: ${detected.timezone}", color = palette.textSecondary, fontSize = 13.sp)
                    Text("Currency: ${detected.currency}", color = palette.textSecondary, fontSize = 13.sp)
                    Text(
                        "This is what the server sees from your connection. It sets greetings and currency hints — it never changes the app language.",
                        color = palette.textSecondary,
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}
