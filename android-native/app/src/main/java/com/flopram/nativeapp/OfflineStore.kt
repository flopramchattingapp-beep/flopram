package com.flopram.nativeapp

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Small on-device cache for native conversations. Cached rows remain readable
 * without a network connection; the server remains authoritative for delivery.
 */
class OfflineStore(context: Context) : SQLiteOpenHelper(context, "flopram_offline.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE chats (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, cachedAt INTEGER NOT NULL)")
        db.execSQL("CREATE TABLE messages (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, payload TEXT NOT NULL, createdAt INTEGER NOT NULL)")
        db.execSQL("CREATE INDEX messages_chat_created ON messages(chatId, createdAt)")
        db.execSQL("CREATE TABLE outbox (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, text TEXT NOT NULL, createdAt INTEGER NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Versioned migrations will be added before the database schema changes.
    }

    @Synchronized
    fun cacheChats(chats: JSONArray) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until chats.length()) {
                val chat = chats.optJSONObject(i) ?: continue
                val id = chat.optString("id")
                if (id.isBlank()) continue
                val values = ContentValues().apply {
                    put("id", id)
                    put("payload", chat.toString())
                    put("cachedAt", System.currentTimeMillis())
                }
                db.insertWithOnConflict("chats", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    @Synchronized
    fun cacheMessages(chatId: String, messages: JSONArray) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (i in 0 until messages.length()) {
                val message = messages.optJSONObject(i) ?: continue
                val id = message.optString("id")
                if (id.isBlank()) continue
                val values = ContentValues().apply {
                    put("id", id)
                    put("chatId", chatId)
                    put("payload", message.toString())
                    put("createdAt", runCatching { Instant.parse(message.optString("createdAt")).toEpochMilli() }.getOrDefault(System.currentTimeMillis()))
                }
                db.insertWithOnConflict("messages", null, values, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }


    @Synchronized
    fun queueMessage(chatId: String, text: String): String {
        val id = java.util.UUID.randomUUID().toString()
        val values = ContentValues().apply {
            put("id", id); put("chatId", chatId); put("text", text)
            put("createdAt", System.currentTimeMillis())
        }
        writableDatabase.insertOrThrow("outbox", null, values)
        return id
    }

    @Synchronized
    fun pendingForChat(chatId: String): List<JSONObject> {
        val items = mutableListOf<JSONObject>()
        readableDatabase.rawQuery("SELECT id, text, createdAt FROM outbox WHERE chatId = ? ORDER BY createdAt ASC", arrayOf(chatId)).use { cursor ->
            while (cursor.moveToNext()) {
                items.add(JSONObject().put("id", cursor.getString(0)).put("text", cursor.getString(1))
                    .put("createdAt", cursor.getLong(2)).put("pending", true))
            }
        }
        return items
    }

    @Synchronized
    fun removePending(id: String) {
        writableDatabase.delete("outbox", "id = ?", arrayOf(id))
    }

    @Synchronized
    fun readChats(): JSONArray = JSONArray().also { result ->
        readableDatabase.rawQuery("SELECT payload FROM chats ORDER BY cachedAt DESC", null).use { cursor ->
            while (cursor.moveToNext()) result.put(JSONObject(cursor.getString(0)))
        }
    }

    @Synchronized
    fun readMessages(chatId: String): JSONArray = JSONArray().also { result ->
        readableDatabase.rawQuery("SELECT payload FROM messages WHERE chatId = ? ORDER BY createdAt ASC", arrayOf(chatId)).use { cursor ->
            while (cursor.moveToNext()) result.put(JSONObject(cursor.getString(0)))
        }
    }
}
