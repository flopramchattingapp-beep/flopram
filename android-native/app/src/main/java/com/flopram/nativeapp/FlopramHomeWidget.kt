package com.flopram.nativeapp

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.view.View
import android.widget.RemoteViews
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Personal chat widget: recent conversations show real contact photos,
 * open directly into a chat, or launch a compact quick-reply sheet without
 * opening the full Flopram activity.
 */
class FlopramHomeWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val suggestions = runCatching {
                    JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                        .getString(KEY_SUGGESTIONS, "[]").orEmpty())
                }.getOrDefault(JSONArray())
                val client = NativeNetwork.clientBuilder().callTimeout(6, TimeUnit.SECONDS).build()
                val avatarBitmaps = (0 until minOf(3, suggestions.length())).map { index ->
                    val avatarUrl = suggestions.optJSONObject(index)?.optString("avatar").orEmpty()
                    if (avatarUrl.isBlank() || avatarUrl == "null") null else runCatching {
                        val request = Request.Builder().url(absoluteMediaUrl(avatarUrl)).get().build()
                        client.newCall(request).execute().use { response ->
                            if (response.isSuccessful) response.body?.byteStream()?.use { BitmapFactory.decodeStream(it) } else null
                        }
                    }.getOrNull()
                }
                withContext(Dispatchers.Main) {
                    ids.forEach { id ->
                        val views = RemoteViews(context.packageName, R.layout.flopram_home_widget)
                        val open = Intent(context, MainActivity::class.java).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                        }
                        val pendingOpen = PendingIntent.getActivity(
                            context, id, open,
                            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                        )
                        views.setOnClickPendingIntent(R.id.flopram_widget_root, pendingOpen)
                        views.setOnClickPendingIntent(R.id.flopram_widget_open, pendingOpen)

                        val rowIds = intArrayOf(R.id.flopram_widget_row_1, R.id.flopram_widget_row_2, R.id.flopram_widget_row_3)
                        val nameIds = intArrayOf(R.id.flopram_widget_chat_1, R.id.flopram_widget_chat_2, R.id.flopram_widget_chat_3)
                        val avatarIds = intArrayOf(R.id.flopram_widget_avatar_1, R.id.flopram_widget_avatar_2, R.id.flopram_widget_avatar_3)
                        val replyIds = intArrayOf(R.id.flopram_widget_reply_1, R.id.flopram_widget_reply_2, R.id.flopram_widget_reply_3)

                        rowIds.forEachIndexed { index, rowId ->
                            val item = suggestions.optJSONObject(index)
                            if (item == null) {
                                views.setViewVisibility(rowId, View.GONE)
                            } else {
                                views.setViewVisibility(rowId, View.VISIBLE)
                                val chatId = item.optString("id")
                                val title = item.optString("title").ifBlank { "Recent chat" }
                                views.setTextViewText(nameIds[index], title)
                                val avatar = avatarBitmaps.getOrNull(index)
                                if (avatar != null) views.setImageViewBitmap(avatarIds[index], avatar)
                                else views.setImageViewResource(avatarIds[index], R.mipmap.ic_launcher)

                                val chatIntent = Intent(context, MainActivity::class.java).apply {
                                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                                    putExtra(FlopramNotifications.EXTRA_CHAT_ID, chatId)
                                    putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, title)
                                }
                                val chatPending = PendingIntent.getActivity(
                                    context, id * 10 + index + 1, chatIntent,
                                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                                )
                                views.setOnClickPendingIntent(nameIds[index], chatPending)

                                val replyIntent = Intent(context, FlopramWidgetReplyActivity::class.java).apply {
                                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                    putExtra(FlopramNotifications.EXTRA_CHAT_ID, chatId)
                                    putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, title)
                                }
                                val replyPending = PendingIntent.getActivity(
                                    context, id * 10 + index + 5, replyIntent,
                                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                                )
                                views.setOnClickPendingIntent(replyIds[index], replyPending)
                            }
                        }
                        manager.updateAppWidget(id, views)
                    }
                }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        private const val PREFS = "flopram_home_widget"
        private const val KEY_SUGGESTIONS = "chat_suggestions"

        internal fun updateSuggestions(context: Context, chats: List<NativeChat>) {
            val json = JSONArray()
            chats.asSequence().filter { !it.isArchived }.take(3).forEach { chat ->
                json.put(
                    JSONObject()
                        .put("id", chat.id)
                        .put("title", chat.title.take(48))
                        .put("avatar", chat.avatar ?: JSONObject.NULL)
                )
            }
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_SUGGESTIONS, json.toString()).apply()
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, FlopramHomeWidget::class.java))
            if (ids.isNotEmpty()) FlopramHomeWidget().onUpdate(context, manager, ids)
        }
    }
}
