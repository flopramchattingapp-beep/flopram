package com.flopram.app.data

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

data class AuthSession(
    val token: String,
    val userId: String,
    val username: String,
)

/**
 * Phase 2 native API client. Talks to the same Express API the web client uses
 * (POST /api/auth/register, POST /api/auth/login, GET /api/auth/me) over
 * HttpURLConnection. Tokens persist in SharedPreferences.
 */
class FlopramApiClient(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("flopram_native_session", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString("token", null)
        set(value) { prefs.edit().putString("token", value).apply() }

    var userId: String?
        get() = prefs.getString("userId", null)
        set(value) { prefs.edit().putString("userId", value).apply() }

    var username: String?
        get() = prefs.getString("username", null)
        set(value) { prefs.edit().putString("username", value).apply() }

    fun clearSession() {
        prefs.edit().clear().apply()
        token = null
        userId = null
        username = null
    }

    fun login(email: String, password: String): Result<AuthSession> {
        val (code, json) = execute(
            method = "POST",
            path = "/api/auth/login",
            body = JSONObject().put("email", email).put("password", password),
        )
        if (code !in 200..299) {
            return Result.failure(IllegalStateException(json.optString("error", "Login failed with status $code")))
        }
        val token = json.optString("token")
        if (token.isEmpty()) return Result.failure(IllegalStateException("Login response missing token"))
        val userJson = json.optJSONObject("user")
        return sessionFrom(token, userJson).fold(
            onSuccess = { session -> Result.success(session) },
            onFailure = { Result.failure(it) },
        )
    }

    fun register(username: String, email: String, password: String): Result<AuthSession> {
        val (code, json) = execute(
            method = "POST",
            path = "/api/auth/register",
            body = JSONObject()
                .put("username", username)
                .put("email", email)
                .put("password", password),
        )
        if (code !in 200..299) {
            return Result.failure(IllegalStateException(json.optString("error", "Registration failed with status $code")))
        }
        val token = json.optString("token")
        if (token.isEmpty()) return Result.failure(IllegalStateException("Registration response missing token"))
        return sessionFrom(token, json.optJSONObject("user")).fold(
            onSuccess = { session -> Result.success(session) },
            onFailure = { Result.failure(it) },
        )
    }

    private fun sessionFrom(token: String, userJson: JSONObject?): Result<AuthSession> {
        val session = AuthSession(
            token = token,
            userId = userJson?.optString("id") ?: "",
            username = userJson?.optString("username")?.takeIf { it.isNotBlank() } ?: "",
        )
        prefs.edit().putString("token", token).putString("userId", session.userId).putString("username", session.username).apply()
        return Result.success(session)
    }

    private fun execute(method: String, path: String, body: JSONObject?): Pair<Int, JSONObject> {
        val connection = URL(BASE_URL + path).openConnection() as HttpURLConnection
        return try {
            connection.requestMethod = if (method.equals("POST", ignoreCase = true)) "POST" else "GET"
            connection.connectTimeout = 15000
            connection.readTimeout = 20000
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "application/json")
            token?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                connection.doOutput = true
                connection.outputStream.use { stream ->
                    stream.write(body.toString().toByteArray(Charsets.UTF_8))
                }
            }
            val code = connection.responseCode
            val stream: InputStream? = if (code in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.use {
                val buffer = ByteArray(8192)
                val out = ByteArrayOutputStream()
                var n: Int
                while (true) {
                    n = it.read(buffer, 0, buffer.size)
                    if (n < 0) break
                    if (n > 0) out.write(buffer, 0, n)
                }
                out.toString("UTF-8")
            } ?: "{}"
            return code to JSONObject(text)
        } finally {
            connection.disconnect()
        }
    }

    companion object {
        const val BASE_URL: String = "https://flopram.onrender.com"
    }
}
