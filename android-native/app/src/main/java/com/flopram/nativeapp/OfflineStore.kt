package com.flopram.nativeapp

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

/**
 * Small on-device cache for native conversations. Cached rows remain readable
 * without a network connection; the server remains authoritative for delivery.
 */
class OfflineStore(context: Context) : SQLiteOpenHelper(context, "flopram_offline.db", null, 2) {
    private val keyAlias = "flopram_offline_cache_key"

    private fun encryptionKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (!store.containsAlias(keyAlias)) {
            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            generator.init(KeyGenParameterSpec.Builder(keyAlias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build())
            generator.generateKey()
        }
        return store.getKey(keyAlias, null) as SecretKey
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, encryptionKey())
        val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)
    }

    private fun decrypt(value: String): String {
        val packed = Base64.decode(value, Base64.NO_WRAP)
        require(packed.size > 12) { "Invalid encrypted cache entry" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, encryptionKey(), GCMParameterSpec(128, packed.copyOfRange(0, 12)))
        return String(cipher.doFinal(packed.copyOfRange(12, packed.size)), Charsets.UTF_8)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE chats (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, cachedAt INTEGER NOT NULL)")
        db.execSQL("CREATE TABLE messages (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, payload TEXT NOT NULL, createdAt INTEGER NOT NULL)")
        db.execSQL("CREATE INDEX messages_chat_created ON messages(chatId, createdAt)")
        db.execSQL("CREATE TABLE outbox (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, text TEXT NOT NULL, createdAt INTEGER NOT NULL)")
        db.execSQL("CREATE TABLE catalogues (userId TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, cachedAt INTEGER NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // 4.4.5: home catalogue cache for "From businesses you chat with".
        if (oldVersion < 2) {
            db.execSQL("CREATE TABLE IF NOT EXISTS catalogues (userId TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, cachedAt INTEGER NOT NULL)")
        }
    }

    /**
     * 4.4.5 — cache one business's public catalogue (the raw
     * GET /api/catalog/:userId response) so the home catalogue section works
     * offline like chats and messages. Catalogue data is public business
     * data, so it uses the same encrypted store as the rest of the cache.
     */
    @Synchronized
    fun cacheCatalogue(userId: String, catalogue: JSONObject) {
        val values = ContentValues().apply {
            put("userId", userId)
            put("payload", encrypt(catalogue.toString()))
            put("cachedAt", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("catalogues", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    fun readCatalogues(): JSONArray = JSONArray().also { result ->
        readableDatabase.rawQuery("SELECT payload FROM catalogues ORDER BY cachedAt DESC", null).use { cursor ->
            while (cursor.moveToNext()) result.put(JSONObject(decrypt(cursor.getString(0))))
        }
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
                    put("payload", encrypt(chat.toString()))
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
                    put("payload", encrypt(message.toString()))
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
            put("id", id); put("chatId", chatId); put("text", encrypt(text))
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
                items.add(JSONObject().put("id", cursor.getString(0)).put("text", decrypt(cursor.getString(1)))
                    .put("createdAt", cursor.getLong(2)).put("pending", true))
            }
        }
        return items
    }

    @Synchronized
    fun clearAll() {
        writableDatabase.beginTransaction()
        try {
            writableDatabase.delete("chats", null, null)
            writableDatabase.delete("messages", null, null)
            writableDatabase.delete("outbox", null, null)
            writableDatabase.delete("catalogues", null, null)
            writableDatabase.setTransactionSuccessful()
        } finally { writableDatabase.endTransaction() }
    }

    @Synchronized
    fun removePending(id: String) {
        writableDatabase.delete("outbox", "id = ?", arrayOf(id))
    }

    @Synchronized
    fun readChats(): JSONArray = JSONArray().also { result ->
        readableDatabase.rawQuery("SELECT payload FROM chats ORDER BY cachedAt DESC", null).use { cursor ->
            while (cursor.moveToNext()) result.put(JSONObject(decrypt(cursor.getString(0))))
        }
    }

    @Synchronized
    fun readMessages(chatId: String): JSONArray = JSONArray().also { result ->
        readableDatabase.rawQuery("SELECT payload FROM messages WHERE chatId = ? ORDER BY createdAt ASC", arrayOf(chatId)).use { cursor ->
            while (cursor.moveToNext()) result.put(JSONObject(decrypt(cursor.getString(0))))
        }
    }
}
