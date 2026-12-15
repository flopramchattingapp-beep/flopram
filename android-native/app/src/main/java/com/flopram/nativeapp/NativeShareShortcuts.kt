package com.flopram.nativeapp

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import androidx.core.app.Person
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * Publishes recent conversations as Android conversation shortcuts.
 * Each shortcut and Person carries the contact's real profile image so
 * Android's launcher and Sharesheet do not substitute the generic robot icon.
 */
internal object NativeShareShortcuts {
    suspend fun publish(context: Context, chats: List<NativeChat>) {
        val imageClient = NativeNetwork.clientBuilder()
            .callTimeout(6, TimeUnit.SECONDS)
            .build()
        val shortcuts = withContext(Dispatchers.IO) {
            chats.asSequence()
                .filter { !it.isArchived }
                .take(6)
                .map { chat ->
                    val avatar = chat.avatar
                        ?.takeIf { it.isNotBlank() }
                        ?.let(::absoluteMediaUrl)
                        ?.takeIf { it.startsWith("https://", ignoreCase = true) || it.startsWith("http://", ignoreCase = true) }
                        ?.let { url ->
                            runCatching {
                                imageClient.newCall(Request.Builder().url(url).get().build()).execute().use { response ->
                                    if (response.isSuccessful) {
                                        response.body?.byteStream()?.use { BitmapFactory.decodeStream(it) }
                                    } else null
                                }
                            }.getOrNull()
                        }
                    val icon = avatar?.let { IconCompat.createWithAdaptiveBitmap(it) }
                        ?: IconCompat.createWithResource(context, R.mipmap.ic_launcher)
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
                        .setIcon(icon.toIcon(context))
                        .build()
                    ShortcutInfoCompat.Builder(context, "flopram-chat-${chat.id.hashCode()}")
                        .setShortLabel(chat.title.take(25))
                        .setLongLabel("Message ${chat.title}".take(45))
                        .setIcon(icon)
                        .setIntent(intent)
                        .setPerson(person)
                        .setLongLived(true)
                        .setCategories(setOf("android.shortcut.conversation"))
                        .build()
                }
                .toList()
        }
        runCatching { ShortcutManagerCompat.setDynamicShortcuts(context, shortcuts) }
    }
}
