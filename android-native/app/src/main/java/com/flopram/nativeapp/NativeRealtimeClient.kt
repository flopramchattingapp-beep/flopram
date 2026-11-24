package com.flopram.nativeapp

import io.socket.client.IO
import io.socket.client.Socket
import org.json.JSONObject
import java.net.URI

/**
 * Authenticated foreground realtime transport.
 *
 * The server verifies the JWT from handshake.auth.token and joins the
 * user's conversation rooms. This client deliberately only forwards events;
 * API refreshes remain the source of truth for persisted messages.
 */
internal class NativeRealtimeClient(
    serverUrl: String,
    token: String,
    private val onMessage: (JSONObject) -> Unit,
    private val onNotification: (JSONObject) -> Unit,
    private val onConnectionError: (String) -> Unit = {}
) {
    private val socket: Socket = IO.socket(
        URI.create(serverUrl),
        IO.Options().apply {
            auth = mapOf("token" to token)
            reconnection = true
            reconnectionAttempts = Int.MAX_VALUE
            reconnectionDelay = 1_000
            timeout = 20_000
        }
    )

    init {
        socket.on("receive-message") { args ->
            (args.firstOrNull() as? JSONObject)?.let(onMessage)
        }
        socket.on("notification") { args ->
            (args.firstOrNull() as? JSONObject)?.let(onNotification)
        }
        socket.on(Socket.EVENT_CONNECT_ERROR) { args ->
            onConnectionError(args.firstOrNull()?.toString() ?: "Realtime connection failed")
        }
    }

    fun connect() {
        if (!socket.connected()) socket.connect()
    }

    fun joinChat(chatId: String) {
        if (chatId.isNotBlank() && socket.connected()) socket.emit("join-chat", chatId)
    }

    fun close() {
        socket.off()
        socket.disconnect()
        socket.close()
    }
}
