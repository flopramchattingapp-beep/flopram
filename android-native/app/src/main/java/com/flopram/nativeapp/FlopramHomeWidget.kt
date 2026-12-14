package com.flopram.nativeapp

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.ComponentName
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject

/**
 * Small launcher widget that provides a one-tap entry into Flopram.
 * Keep the widget independent of network/account state so it remains useful
 * and fast on devices with intermittent connectivity.
 */
class FlopramHomeWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { id ->
            val views = RemoteViews(context.packageName, R.layout.flopram_home_widget)
            val open = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pending = PendingIntent.getActivity(
                context, id, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.flopram_widget_root, pending)
            views.setOnClickPendingIntent(R.id.flopram_widget_open, pending)
            val suggestions = runCatching {
                JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SUGGESTIONS, "[]").orEmpty())
            }.getOrDefault(JSONArray())
            val suggestionIds = intArrayOf(R.id.flopram_widget_chat_1, R.id.flopram_widget_chat_2, R.id.flopram_widget_chat_3)
            suggestionIds.forEachIndexed { index, viewId ->
                val item = suggestions.optJSONObject(index)
                if (item == null) {
                    views.setViewVisibility(viewId, android.view.View.GONE)
                } else {
                    views.setViewVisibility(viewId, android.view.View.VISIBLE)
                    views.setTextViewText(viewId, item.optString("title").ifBlank { "Recent chat" })
                    val chatIntent = Intent(context, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                        putExtra(FlopramNotifications.EXTRA_CHAT_ID, item.optString("id"))
                        putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, item.optString("title"))
                    }
                    val chatPending = PendingIntent.getActivity(
                        context, id * 10 + index + 1, chatIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    views.setOnClickPendingIntent(viewId, chatPending)
                }
            }
            manager.updateAppWidget(id, views)
        }
    }

    companion object {
        private const val PREFS = "flopram_home_widget"
        private const val KEY_SUGGESTIONS = "chat_suggestions"

        internal fun updateSuggestions(context: Context, chats: List<NativeChat>) {
            val json = JSONArray()
            chats.asSequence().filter { !it.isArchived }.take(3).forEach { chat ->
                json.put(JSONObject().put("id", chat.id).put("title", chat.title.take(48)))
            }
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_SUGGESTIONS, json.toString()).apply()
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, FlopramHomeWidget::class.java))
            if (ids.isNotEmpty()) FlopramHomeWidget().onUpdate(context, manager, ids)
        }
    }
}
