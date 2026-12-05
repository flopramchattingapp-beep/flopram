package com.flopram.nativeapp

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Keeps the process and microphone/camera capture alive while a WebRTC call
 * is active. Android 14+ requires the microphone foreground-service type for
 * capture to continue when the call screen is not in front.
 */
class FlopramCallService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        val peerName = intent?.getStringExtra(EXTRA_PEER_NAME).orEmpty().ifBlank { "Flopram call" }
        val video = intent?.getBooleanExtra(EXTRA_VIDEO, false) == true
        createChannel()
        val notification = buildNotification(peerName, video)
        val type = if (video) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        } else {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        val started = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(NOTIFICATION_ID, notification, type)
            } else {
                // Microphone/camera foreground types only exist on Android 11+.
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        }.getOrDefault(false)
        if (!started) stopSelf()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        super.onDestroy()
    }

    private fun buildNotification(peerName: String, video: Boolean): Notification {
        val open = PendingIntent.getActivity(
            this,
            71,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val end = PendingIntent.getBroadcast(
            this,
            72,
            Intent(this, NotificationActionReceiver::class.java).apply {
                action = FlopramNotifications.ACTION_END_CALL
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ONGOING_CALL)
            .setSmallIcon(R.drawable.ic_flopram_notification)
            .setContentTitle(if (video) "Video call with $peerName" else "Voice call with $peerName")
            .setContentText("Tap to return to the call")
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .addAction(R.drawable.ic_flopram_notification, "End call", end)
            .build()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ONGOING_CALL) != null) return
        val channel = NotificationChannel(
            CHANNEL_ONGOING_CALL,
            "Ongoing calls",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shown while a Flopram call is active"
            setShowBadge(false)
            setSound(null, null)
        }
        manager.createNotificationChannel(channel)
    }

    companion object {
        private const val CHANNEL_ONGOING_CALL = "flopram_call_ongoing"
        private const val NOTIFICATION_ID = 7101
        private const val ACTION_STOP = "com.flopram.nativeapp.action.STOP_CALL_SERVICE"
        private const val EXTRA_PEER_NAME = "com.flopram.nativeapp.extra.CALL_PEER_NAME"
        private const val EXTRA_VIDEO = "com.flopram.nativeapp.extra.CALL_VIDEO"

        fun start(context: Context, peerName: String, video: Boolean) {
            val intent = Intent(context, FlopramCallService::class.java).apply {
                putExtra(EXTRA_PEER_NAME, peerName)
                putExtra(EXTRA_VIDEO, video)
            }
            runCatching { ContextCompat.startForegroundService(context, intent) }
        }

        fun stop(context: Context) {
            runCatching {
                context.stopService(Intent(context, FlopramCallService::class.java))
            }
        }
    }
}
