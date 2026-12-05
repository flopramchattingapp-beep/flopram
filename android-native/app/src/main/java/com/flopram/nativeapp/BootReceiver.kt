package com.flopram.nativeapp

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Restarts background delivery after a reboot or an app update. The service
 * re-reads the encrypted session token, so a signed-out device stays silent.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            return
        }
        if (!NotificationPreferences.backgroundDeliveryEnabled(context)) return
        FlopramNotificationService.start(context)
    }
}
