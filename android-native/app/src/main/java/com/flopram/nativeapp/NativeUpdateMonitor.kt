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
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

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
            manager.cancelUniqueWork(FlopramUpdateWorker.INITIAL_WORK_NAME)
            return
        }
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        // Check once as soon as connectivity permits, then retain the 12-hour
        // background cadence. KEEP prevents shell recompositions from queuing
        // duplicate immediate checks.
        val initial = OneTimeWorkRequestBuilder<FlopramUpdateWorker>()
            .setConstraints(constraints)
            .build()
        manager.enqueueUniqueWork(
            FlopramUpdateWorker.INITIAL_WORK_NAME,
            ExistingWorkPolicy.KEEP,
            initial
        )
        val request = PeriodicWorkRequestBuilder<FlopramUpdateWorker>(12, TimeUnit.HOURS)
            .setConstraints(constraints)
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

            val apkUrl = update.optString("apkUrl")
            val sha256 = update.optString("sha256").lowercase()
            require(apkUrl.startsWith("https://flopram.vercel.app/downloads/native/"))
            require(sha256.matches(Regex("[a-f0-9]{64}")))
            val apk = File(applicationContext.cacheDir, "updates/Flopram-$version.apk")
            apk.parentFile?.mkdirs()
            val downloadRequest = Request.Builder().url(apkUrl).get().build()
            client.newCall(downloadRequest).execute().use { response ->
                require(response.isSuccessful && response.request.url.isHttps &&
                    response.request.url.host == "flopram.vercel.app")
                val body = response.body ?: error("Empty update download")
                val digest = MessageDigest.getInstance("SHA-256")
                body.byteStream().use { input ->
                    FileOutputStream(apk).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var total = 0L
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            total += count
                            require(total <= 200L * 1024L * 1024L)
                            digest.update(buffer, 0, count)
                            output.write(buffer, 0, count)
                        }
                        output.fd.sync()
                    }
                }
                val actual = digest.digest().joinToString("") { "%02x".format(it) }
                require(actual == sha256) { "Update checksum mismatch" }
            }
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
        const val INITIAL_WORK_NAME = "flopram_initial_update_check"
    }
}
