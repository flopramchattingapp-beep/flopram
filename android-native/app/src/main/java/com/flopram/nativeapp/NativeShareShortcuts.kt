package com.flopram.nativeapp

import android.content.Context
import android.content.Intent
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.app.Person

/**
 * Publishes a small set of recent conversations as long-lived conversation
 * shortcuts. Android uses these for direct-share suggestions in the system
 * Sharesheet, in addition to Flopram's in-app ShareTargetSheet.
 */
internal object NativeShareShortcuts {
    fun publish(context: Context, chats: List<NativeChat>) {
        val shortcuts = chats.asSequence()
            .filter { !it.isArchived }
            .take(6)
            .map { chat ->
                val intent = Intent(context, MainActivity::class.java).apply {
                    action = Intent.ACTION_SEND
                    type = "*/*"
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    putExtra(FlopramNotifications.EXTRA_CHAT_ID, chat.id)
                    putExtra(FlopramNotifications.EXTRA_CHAT_TITLE, chat.title)
                }
                val person = Person.Builder()
                    .setName(chat.title)
                    .setKey(chat.id)
                    .build()
                ShortcutInfoCompat.Builder(context, "flopram-chat-${chat.id.hashCode()}")
                    .setShortLabel(chat.title.take(25))
                    .setLongLabel("Message ${chat.title}".take(45))
                    .setIntent(intent)
                    .setPerson(person)
                    .setLongLived(true)
                    .setCategories(setOf(ShortcutInfoCompat.SHORTCUT_CATEGORY_CONVERSATION))
                    .build()
            }
            .toList()
        runCatching { ShortcutManagerCompat.setDynamicShortcuts(context, shortcuts) }
    }
}
