package com.flopram.nativeapp

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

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
            manager.updateAppWidget(id, views)
        }
    }
}
