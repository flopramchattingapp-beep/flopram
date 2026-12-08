package com.flopram.nativeapp

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

internal object NativeUpdatePreferences {
    private const val PREFS = "flopram_update_preferences"
    private const val AUTO_CHECK = "automatic_checks"
    private const val ALERTS = "update_notifications"

    fun automaticChecks(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(AUTO_CHECK, true)

    fun notificationsEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ALERTS, true)

    fun setAutomaticChecks(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(AUTO_CHECK, enabled).apply()
        schedule(context, enabled)
    }

    fun setNotificationsEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(ALERTS, enabled).apply()
    }

    fun schedule(context: Context, enabled: Boolean = automaticChecks(context)) {
        val manager = WorkManager.getInstance(context)
        if (!enabled) {
            manager.cancelUniqueWork(FlopramUpdateWorker.WORK_NAME)
            return
        }
        val request = PeriodicWorkRequestBuilder<FlopramUpdateWorker>(12, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        manager.enqueueUniquePeriodicWork(
            FlopramUpdateWorker.WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }
}

internal class FlopramUpdateWorker(
    context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if (!NativeUpdatePreferences.automaticChecks(applicationContext)) return Result.success()
        return try {
            val request = Request.Builder()
                .url("https://flopram.vercel.app/mobile-updates/staging.json")
                .header("Cache-Control", "no-cache")
                .build()
            val client = NativeNetwork.clientBuilder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .build()
            val update = client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return Result.retry()
                require(response.request.url.isHttps && response.request.url.host == "flopram.vercel.app")
                JSONObject(response.body?.string().orEmpty())
            }
            val version = update.optString("version")
            val code = update.optInt("versionCode", 0)
            if (update.optString("channel") != "staging" || code <= BuildConfig.VERSION_CODE ||
                !version.matches(Regex("\\d+\\.\\d+\\.\\d+"))) return Result.success()

            if (NativeUpdatePreferences.notificationsEnabled(applicationContext)) {
                postUpdateNotification(version, update.optString("notes"))
            }
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun postUpdateNotification(version: String, notes: String) {
        val context = applicationContext
        val channelId = "flopram_app_updates"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId, "App updates", NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "New Flopram versions and release announcements"
                setShowBadge(true)
            }
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("com.flopram.nativeapp.extra.OPEN_APP_UPDATES", true)
        }
        val pending = PendingIntent.getActivity(
            context, 7403, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle("Flopram $version is available")
            .setContentText(notes.ifBlank { "A newer Flopram version is ready. Open Settings → App updates." })
            .setStyle(NotificationCompat.BigTextStyle().bigText(notes.ifBlank {
                "A newer Flopram version is ready. Open Settings → App updates to download and install it."
            }))
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(7403, notification) }
    }

    companion object {
        const val WORK_NAME = "flopram_periodic_update_check"
    }
}
