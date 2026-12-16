package com.flopram.nativeapp

import android.app.PendingIntent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.net.URL

/**
 * Home-screen chat cards fed by the same incoming-message events as native
 * notifications. Each card shows the sender's real profile photo and opens
 * a compact quick-reply surface instead of the full Flopram activity.
 */
class FlopramPersonalChatWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { id -> renderAsync(context.applicationContext, manager, id) }
    }

    companion object {
        private const val PREFS = "flopram_personal_chat_widget"
        private const val KEY_CHATS = "recent_chats"
        private const val MAX_CHATS = 4

        fun recordMessage(context: Context, payload: JSONObject) {
            val chatId = payload.optString("chatId").takeIf { it.isNotBlank() } ?: return
            val message = payload.optJSONObject("message") ?: JSONObject()
            val sender = message.optJSONObject("sender") ?: JSONObject()
            val chatName = payload.optString("chatName")
                .takeIf { it.isNotBlank() && it != "Chat" }
                ?: sender.optString("username").ifBlank { "Flopram chat" }
            val incomingAvatar = payload.optString("chatAvatar")
                .takeIf { it.isNotBlank() && it != "null" }
                ?: sender.optString("avatar").takeIf { it.isNotBlank() && it != "null" }.orEmpty()
            val preview = message.optString("text").takeIf { it.isNotBlank() }
                ?: when (message.optString("type")) {
                    "image" -> "Photo"
                    "video" -> "Video"
                    "audio" -> "Voice note"
                    "file" -> "Document"
                    else -> "New message"
                }

            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val previous = runCatching { JSONArray(prefs.getString(KEY_CHATS, "[]")) }.getOrDefault(JSONArray())
            val existingAvatar = (0 until previous.length())
                .mapNotNull { previous.optJSONObject(it) }
                .firstOrNull { it.optString("chatId") == chatId }
                ?.optString("avatar")
                .orEmpty()
            val avatar = incomingAvatar.ifBlank { existingAvatar }
            val next = JSONArray()
            for (index in 0 until previous.length()) {
                val item = previous.optJSONObject(index) ?: continue
                if (item.optString("chatId") != chatId) next.put(item)
            }
            next.put(
                JSONObject()
                    .put("chatId", chatId)
                    .put("chatName", chatName)
                    .put("avatar", avatar)
                    .put("preview", preview)
            )
            val limited = JSONArray()
            for (index in (next.length() - 1).coerceAtLeast(0) downTo 0) {
                if (limited.length() >= MAX_CHATS) break
                limited.put(next.getJSONObject(index))
            }
            prefs.edit().putString(KEY_CHATS, limited.toString()).apply()
            publishLauncherShortcuts(context, limited)
            refresh(context)
        }

        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, FlopramPersonalChatWidget::class.java))
            ids.forEach { id -> renderAsync(context.applicationContext, manager, id) }
        }

        private fun renderAsync(context: Context, manager: AppWidgetManager, widgetId: Int) {
            Thread {
                val views = RemoteViews(context.packageName, R.layout.flopram_personal_chat_widget)
                views.removeAllViews(R.id.personal_chat_widget_rows)
                val chats = runCatching {
                    JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_CHATS, "[]"))
                }.getOrDefault(JSONArray())
                if (chats.length() == 0) {
                    views.setViewVisibility(R.id.personal_chat_widget_empty, android.view.View.VISIBLE)
                } else {
                    views.setViewVisibility(R.id.personal_chat_widget_empty, android.view.View.GONE)
                }

                for (index in 0 until chats.length()) {
                    val item = chats.optJSONObject(index) ?: continue
                    val chatId = item.optString("chatId")
                    if (chatId.isBlank()) continue
                    val row = RemoteViews(context.packageName, R.layout.flopram_personal_chat_widget_row)
                    row.setTextViewText(R.id.personal_chat_widget_name, item.optString("chatName", "Chat"))
                    row.setTextViewText(R.id.personal_chat_widget_preview, item.optString("preview", "New message"))
                    val avatarUrl = item.optString("avatar")
                    val avatar = downloadAvatar(avatarUrl)
                    row.setImageViewBitmap(
                        R.id.personal_chat_widget_avatar,
                        avatar ?: createMonogramAvatar(item.optString("chatName", "Flopram chat"))
                    )

                    val reply = Intent(context, FlopramWidgetQuickReplyActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        putExtra(FlopramNotifications.EXTRA_CHAT_ID, chatId)
                        putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, item.optString("chatName", "Chat"))
                    }
                    val pending = PendingIntent.getActivity(
                        context,
                        widgetId * 31 + index,
                        reply,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    row.setOnClickPendingIntent(R.id.personal_chat_widget_row, pending)
                    row.setOnClickPendingIntent(R.id.personal_chat_widget_reply, pending)
                    views.addView(R.id.personal_chat_widget_rows, row)
                }
                manager.updateAppWidget(widgetId, views)
            }.start()
        }

        private fun publishLauncherShortcuts(context: Context, chats: JSONArray) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return
            val manager = context.getSystemService(ShortcutManager::class.java) ?: return
            val shortcuts = ArrayList<ShortcutInfo>()
            for (index in 0 until chats.length().coerceAtMost(4)) {
                val item = chats.optJSONObject(index) ?: continue
                val chatId = item.optString("chatId")
                if (chatId.isBlank()) continue
                val name = item.optString("chatName").ifBlank { "Flopram chat" }
                val avatar = downloadAvatar(item.optString("avatar"))
                // Never use the generic Android/Flopram launcher artwork as a
                // conversation identity. If a photo is temporarily unavailable,
                // show a deterministic monogram for that actual contact.
                val icon = Icon.createWithBitmap(
                    avatar ?: createMonogramAvatar(name)
                )
                val openChat = Intent(context, MainActivity::class.java).apply {
                    action = Intent.ACTION_VIEW
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra(FlopramNotifications.EXTRA_CHAT_ID, chatId)
                    putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, name)
                }
                shortcuts += ShortcutInfo.Builder(context, "flopram-chat-$chatId")
                    .setShortLabel(name.take(25))
                    .setLongLabel("Chat with $name")
                    .setIcon(icon)
                    .setIntent(openChat)
                    .setRank(index)
                    .build()
            }
            runCatching { manager.setDynamicShortcuts(shortcuts) }
        }

        private fun downloadAvatar(value: String) = runCatching {
            if (value.isBlank() || value == "null" || value.startsWith("data:")) return@runCatching null
            // The API may return either a full Cloudinary URL or a path relative
            // to the Render media origin. Resolve both exactly as chat avatars do.
            val resolved = absoluteMediaUrl(value)
            if (!resolved.startsWith("https://") && !resolved.startsWith("http://")) return@runCatching null
            val connection = URL(resolved).openConnection().apply {
                connectTimeout = 5000
                readTimeout = 5000
                useCaches = true
            }
            connection.getInputStream().use { input ->
                val decoded = BitmapFactory.decodeStream(input) ?: return@use null
                if (decoded.width == 96 && decoded.height == 96) decoded
                else Bitmap.createScaledBitmap(decoded, 96, 96, true).also { decoded.recycle() }
            }
        }.getOrNull()

        private fun createMonogramAvatar(name: String): Bitmap {
            val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val colors = intArrayOf(
                Color.rgb(76, 65, 210),
                Color.rgb(0, 119, 133),
                Color.rgb(30, 112, 91),
                Color.rgb(145, 75, 145),
                Color.rgb(67, 91, 143)
            )
            val background = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = colors[(name.hashCode().toLong().and(Long.MAX_VALUE) % colors.size).toInt()]
            }
            canvas.drawCircle(48f, 48f, 48f, background)
            val initial = name.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "?"
            val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = 48f
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                textAlign = Paint.Align.CENTER
            }
            canvas.drawText(initial, 48f, 48f - (text.ascent() + text.descent()) / 2f, text)
            return bitmap
        }
    }
}
