// Flopram 4.4.6 — Phase 4/5 calling finish: group calls (audio mesh) + share-in.
// - Group calls: server events exist (join-group-call / group-offer /
//   group-answer / group-ice / group-call-peers, sockets/index.ts:976+).
//   Native had no client at all. This file is the client: a small SFU-less
//   mesh (one PeerConnection per peer), audio-only. Group VIDEO is not
//   implemented — the sheet says so plainly instead of offering a dead
//   video button. Uses FlopramCallManager's shared socket + factory so
//   there is exactly one audio device module and one signalling socket.
// - Share-in: the manifest declares ACTION_SEND / SEND_MULTIPLE but
//   MainActivity.onNewIntent only handled notification/call intents, so
//   sharing into Flopram silently did nothing. ShareInHandler.parse +
//   ShareTargetSheet wire it: pick a chat, text is prefilled as the draft
//   (the user taps Send), media is sent through the existing attachment
//   path. Nothing is auto-sent without the user choosing a target.
// Nothing here is pushed, merged, or signed. No device test exists yet:
// group-call media, share-in from a real app, and the accept-ack retry
// all need two-device verification (see redesign-calling-log.md).

package com.flopram.nativeapp

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Parcelable
import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription

// ---------------------------------------------------------------- share-in

/** Content shared into Flopram from another app. */
internal data class SharedContent(
    val text: String?,
    val uris: List<Uri>,
    val mimeType: String?,
) {
    val summary: String
        get() = when {
            text?.isNotBlank() == true -> text.take(120)
            uris.size == 1 -> "1 file"
            uris.isNotEmpty() -> "${uris.size} files"
            else -> "Shared content"
        }
}

/** Parses ACTION_SEND / SEND_MULTIPLE intents. Returns null for anything else. */
internal object ShareInHandler {
    fun parse(intent: Intent?): SharedContent? {
        if (intent == null) return null
        if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return null
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.takeIf { it.isNotBlank() }
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.takeIf { it.isNotBlank() }
        val uris = mutableListOf<Uri>()
        if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            @Suppress("DEPRECATION")
            val list = intent.getParcelableArrayListExtra<Parcelable>(Intent.EXTRA_STREAM)
            list?.forEach { (it as? Uri)?.let { uri -> uris.add(uri) } }
        } else {
            @Suppress("DEPRECATION")
            (intent.getParcelableExtra<Parcelable>(Intent.EXTRA_STREAM) as? Uri)?.let { uris.add(it) }
        }
        val combinedText = listOfNotNull(subject, text).joinToString("\n").takeIf { it.isNotBlank() }
        if (combinedText == null && uris.isEmpty()) return null
        return SharedContent(text = combinedText, uris = uris, mimeType = intent.type)
    }
}

/**
 * "Share to…" sheet: pick one of the user's existing chats, or start a new
 * one. Text is prefilled as the draft (the user still taps Send); media is
 * sent through the existing attachment path once the chat is open.
 */
@Composable
internal fun ShareTargetSheet(
    content: SharedContent,
    chats: List<NativeChat>,
    onPickChat: (NativeChat) -> Unit,
    onPickNewChat: () -> Unit,
    onPickStatus: () -> Unit = {},
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Share to Flopram", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold) },
        text = {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Filled.Share, contentDescription = null, tint = FlopramPalette.accent)
                    Spacer(Modifier.width(8.dp))
                    Text(content.summary, color = FlopramPalette.textSecondary, fontSize = 13.sp, maxLines = 2)
                }
                Spacer(Modifier.height(12.dp))
                if (chats.isEmpty()) {
                    Text("No conversations yet — start a new chat to share it.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                } else {
                    LazyColumn(modifier = Modifier.fillMaxWidth().height(320.dp)) {
                        items(chats, key = { it.id }) { chat ->
                            Row(
                                modifier = Modifier.fillMaxWidth().clickable { onPickChat(chat) }.padding(vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier.size(40.dp).clip(CircleShape)
                                        .background(FlopramPalette.elevatedSurface),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        if (chat.isGroup) Icons.Filled.Group else Icons.Filled.Person,
                                        contentDescription = null, tint = FlopramPalette.accent,
                                    )
                                }
                                Spacer(Modifier.width(12.dp))
                                Column {
                                    Text(chat.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                    Text(
                                        if (chat.isGroup) "Group conversation" else "Conversation",
                                        color = FlopramPalette.textSecondary, fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onPickStatus) { Text("My Status", color = FlopramPalette.accent) }
                TextButton(onClick = onPickNewChat) { Text("New chat", color = FlopramPalette.accent) }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel", color = FlopramPalette.textSecondary) }
        },
        containerColor = FlopramPalette.surface,
        shape = RoundedCornerShape(18.dp),
    )
}

// ---------------------------------------------------------------- group calls

internal data class GroupCallPeer(
    val userId: String,
    val name: String,
    val avatar: String?,
    val connected: Boolean = false,
)

internal data class GroupCallState(
    val chatId: String = "",
    val title: String = "",
    val joined: Boolean = false,
    val peers: List<GroupCallPeer> = emptyList(),
    val muted: Boolean = false,
    val error: String? = null,
    val joining: Boolean = false,
)

/**
 * Audio-only group-call mesh. One PeerConnection per remote peer; the local
 * audio track is added to each. Signalling goes through the server's
 * group-call events (join-group-call, group-offer/answer/ice). Limits,
 * stated plainly:
 * - Audio only. Group video is not implemented.
 * - Mesh scales poorly past ~4-6 peers (each peer is a full connection);
 *   the sheet shows the peer count so a large group is visibly a mesh call.
 * - No TURN credentials of our own yet: relay falls back to the public
 *   openrelay TURN (same as 1-1 calls) until Cloudflare keys exist.
 * - Not tested on two devices: offer/answer/ICE flow, remote audio, and
 *   leave/cleanup all need a real two-device call to verify.
 */
internal class GroupCallEngine {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val _state = MutableStateFlow(GroupCallState())
    val state: StateFlow<GroupCallState> = _state.asStateFlow()

    private var factory: PeerConnectionFactory? = null
    private var localAudioSource: AudioSource? = null
    private var localAudioTrack: AudioTrack? = null
    private var selfId: String = ""
    private var chatId: String = ""
    private var handlersRegistered = false
    private val peerConnections = mutableMapOf<String, PeerConnection>()
    private val pendingIce = mutableMapOf<String, MutableList<IceCandidate>>()
    private val pendingOffers = mutableMapOf<String, SessionDescription>()

    fun join(context: Context, chatId: String, title: String, selfId: String) {
        if (_state.value.joined || _state.value.joining) return
        this.chatId = chatId
        this.selfId = selfId
        _state.value = GroupCallState(chatId = chatId, title = title, joining = true)
        try {
            val f = FlopramCallManager.sharedPeerFactory(context)
            factory = f
            localAudioSource = f.createAudioSource(MediaConstraints())
            localAudioTrack = f.createAudioTrack("flopram-group-audio", localAudioSource)
            registerHandlers()
            FlopramCallManager.groupSignalEmit(
                "join-group-call",
                JSONObject().put("chatId", chatId).put("type", "voice"),
            )
        } catch (e: Exception) {
            Log.w("GroupCall", "Could not join group call", e)
            _state.value = _state.value.copy(joining = false, error = e.message ?: "Could not join the group call.")
        }
    }

    fun leave() {
        val id = chatId
        runCatching {
            FlopramCallManager.groupSignalEmit("leave-group-call", JSONObject().put("chatId", id))
        }
        peerConnections.values.forEach { runCatching { it.close() } }
        peerConnections.clear()
        pendingIce.clear()
        pendingOffers.clear()
        runCatching { localAudioTrack?.dispose() }
        runCatching { localAudioSource?.dispose() }
        localAudioTrack = null
        localAudioSource = null
        _state.value = GroupCallState()
    }

    fun toggleMute() {
        val muted = !_state.value.muted
        localAudioTrack?.setEnabled(!muted)
        _state.value = _state.value.copy(muted = muted)
    }

    private fun registerHandlers() {
        if (handlersRegistered) return
        handlersRegistered = true
        FlopramCallManager.groupSignalOn("group-call-peers") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val peers = payload.optJSONArray("peers") ?: return@groupSignalOn
            val list = (0 until peers.length()).mapNotNull { i ->
                val p = peers.optJSONObject(i) ?: return@mapNotNull null
                val id = p.optString("userId").ifBlank { p.optString("id") }
                if (id.isBlank() || id == selfId) null
                else GroupCallPeer(
                    userId = id,
                    name = p.optString("username").ifBlank { p.optString("name").ifBlank { "Flopram user" } },
                    avatar = p.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
                )
            }
            _state.value = _state.value.copy(joined = true, joining = false, peers = list, error = null)
            // We are the newcomer: offer to every peer already in the call.
            list.forEach { createOfferTo(it.userId) }
        }
        FlopramCallManager.groupSignalOn("group-call-peer-joined") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val id = payload.optString("userId")
            if (id.isBlank() || id == selfId) return@groupSignalOn
            val peer = GroupCallPeer(
                userId = id,
                name = payload.optString("username").ifBlank { "Flopram user" },
                avatar = payload.optString("avatar").takeIf { it.isNotBlank() && it != "null" },
            )
            _state.value = _state.value.copy(peers = _state.value.peers + peer)
            // Existing members offer to the newcomer; the newcomer also
            // offers back — the first offer wins, the second is ignored
            // (see handleGroupOffer's duplicate guard).
            createOfferTo(id)
        }
        FlopramCallManager.groupSignalOn("group-call-peer-left") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val id = payload.optString("userId")
            closePeer(id)
            _state.value = _state.value.copy(peers = _state.value.peers.filterNot { it.userId == id })
        }
        FlopramCallManager.groupSignalOn("group-offer") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val from = payload.optString("fromUserId").ifBlank { payload.optString("callerId") }
            val sdp = payload.optJSONObject("signalData")?.optString("sdp").orEmpty()
            if (from.isBlank() || from == selfId || sdp.isBlank()) return@groupSignalOn
            handleGroupOffer(from, SessionDescription(SessionDescription.Type.OFFER, sdp))
        }
        FlopramCallManager.groupSignalOn("group-answer") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val from = payload.optString("fromUserId").ifBlank { payload.optString("calleeId") }
            val sdp = payload.optJSONObject("signalData")?.optString("sdp").orEmpty()
            if (from.isBlank() || sdp.isBlank()) return@groupSignalOn
            val pc = peerConnections[from] ?: return@groupSignalOn
            val answer = SessionDescription(SessionDescription.Type.ANSWER, sdp)
            runCatching {
                pc.setRemoteDescription(sdpObserver(onSet = { flushIce(from) }), answer)
            }
        }
        FlopramCallManager.groupSignalOn("group-ice") { payload ->
            if (payload.optString("chatId") != chatId) return@groupSignalOn
            val from = payload.optString("fromUserId")
            val candidate = payload.optJSONObject("candidate") ?: return@groupSignalOn
            val sdp = candidate.optString("candidate")
            if (from.isBlank() || from == selfId || sdp.isBlank()) return@groupSignalOn
            val ice = IceCandidate(
                candidate.optString("sdpMid").takeIf { it.isNotBlank() },
                candidate.optInt("sdpMLineIndex", 0),
                sdp,
            )
            val pc = peerConnections[from]
            if (pc == null) {
                pendingIce.getOrPut(from) { mutableListOf() }.add(ice)
            } else {
                runCatching { pc.addIceCandidate(ice) }
            }
        }
    }

    private fun createPeerConnection(peerId: String): PeerConnection? {
        val f = factory ?: return null
        val config = PeerConnection.RTCConfiguration(FlopramCallManager.groupIceServers()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            enableCpuOveruseDetection = true
        }
        val pc = f.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onIceCandidate(candidate: IceCandidate) {
                FlopramCallManager.groupSignalEmit(
                    "group-ice",
                    JSONObject()
                        .put("chatId", chatId)
                        .put("targetUserId", peerId)
                        .put("candidate", JSONObject()
                            .put("candidate", candidate.sdp)
                            .put("sdpMid", candidate.sdpMid)
                            .put("sdpMLineIndex", candidate.sdpMLineIndex)),
                )
            }
            override fun onAddStream(stream: MediaStream) { markConnected(peerId) }
            override fun onAddTrack(receiver: RtpReceiver, streams: Array<out MediaStream>) { markConnected(peerId) }
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {
                if (state == PeerConnection.IceConnectionState.CONNECTED ||
                    state == PeerConnection.IceConnectionState.COMPLETED
                ) markConnected(peerId)
            }
            override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) {}
            override fun onSignalingChange(state: PeerConnection.SignalingState) {}
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {}
            override fun onRemoveStream(stream: MediaStream) {}
            override fun onDataChannel(dc: org.webrtc.DataChannel) {}
            override fun onRenegotiationNeeded() {}
            override fun onConnectionChange(state: PeerConnection.PeerConnectionState) {
                if (state == PeerConnection.PeerConnectionState.CONNECTED) markConnected(peerId)
            }
        }) ?: return null
        localAudioTrack?.let { pc.addTrack(it, listOf("flopram-group-stream")) }
        peerConnections[peerId] = pc
        return pc
    }

    private fun markConnected(peerId: String) {
        _state.value = _state.value.copy(
            peers = _state.value.peers.map { if (it.userId == peerId) it.copy(connected = true) else it },
        )
    }

    private fun createOfferTo(peerId: String) {
        val pc = peerConnections[peerId] ?: createPeerConnection(peerId) ?: return
        if (pc.signalingState() != PeerConnection.SignalingState.STABLE) return
        pc.createOffer(sdpObserver(onCreate = { offer ->
            pc.setLocalDescription(sdpObserver(), offer)
            FlopramCallManager.groupSignalEmit(
                "group-offer",
                JSONObject()
                    .put("chatId", chatId)
                    .put("targetUserId", peerId)
                    .put("type", "voice")
                    .put("signalData", JSONObject().put("type", "offer").put("sdp", offer.description)),
            )
        }), MediaConstraints())
    }

    private fun handleGroupOffer(from: String, offer: SessionDescription) {
        // Duplicate-offer guard: both sides offer on join; the second offer
        // for an already-negotiating peer is ignored instead of erroring.
        val existing = peerConnections[from]
        if (existing != null && existing.signalingState() != PeerConnection.SignalingState.STABLE) {
            pendingOffers[from] = offer
            return
        }
        val pc = existing ?: createPeerConnection(from) ?: return
        pc.setRemoteDescription(sdpObserver(onSet = {
            flushIce(from)
            pc.createAnswer(sdpObserver(onCreate = { answer ->
                pc.setLocalDescription(sdpObserver(), answer)
                FlopramCallManager.groupSignalEmit(
                    "group-answer",
                    JSONObject()
                        .put("chatId", chatId)
                        .put("targetUserId", from)
                        .put("signalData", JSONObject().put("type", "answer").put("sdp", answer.description)),
                )
            }), MediaConstraints())
        }), offer)
    }

    private fun flushIce(peerId: String) {
        val pc = peerConnections[peerId] ?: return
        pendingIce.remove(peerId)?.forEach { runCatching { pc.addIceCandidate(it) } }
    }

    private fun closePeer(peerId: String) {
        runCatching { peerConnections.remove(peerId)?.close() }
        pendingIce.remove(peerId)
        pendingOffers.remove(peerId)
    }

    private fun sdpObserver(
        onCreate: ((SessionDescription) -> Unit)? = null,
        onSet: (() -> Unit)? = null,
    ): SdpObserver = object : SdpObserver {
        override fun onCreateSuccess(sdp: SessionDescription) { onCreate?.invoke(sdp) }
        override fun onSetSuccess() { onSet?.invoke() }
        override fun onCreateFailure(error: String?) { Log.w("GroupCall", "SDP create failed: $error") }
        override fun onSetFailure(error: String?) { Log.w("GroupCall", "SDP set failed: $error") }
    }
}

/** Full-screen group-call sheet: peer list, mute, leave. Audio only. */
@Composable
internal fun GroupCallSheet(
    engine: GroupCallEngine,
    onLeave: () -> Unit,
) {
    val state by engine.state.collectAsState()
    var elapsedSeconds by remember { mutableStateOf(0) }
    LaunchedEffect(state.joined) {
        if (!state.joined) return@LaunchedEffect
        while (true) {
            delay(1000L)
            elapsedSeconds++
        }
    }
    val minutes = elapsedSeconds / 60
    val seconds = (elapsedSeconds % 60).toString().padStart(2, '0')
    AlertDialog(
        onDismissRequest = {},
        title = {
            Text(state.title.ifBlank { "Group call" }, color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        },
        text = {
            Column {
                Text(
                    when {
                        state.error != null -> state.error!!
                        state.joining -> "Joining the group call…"
                        state.joined -> "In call · $minutes:$seconds · ${state.peers.size + 1} in call"
                        else -> "Group voice call (audio only)"
                    },
                    color = if (state.error != null) Color(0xFFFF8A80) else FlopramPalette.textSecondary,
                    fontSize = 13.sp,
                )
                if (state.joining) {
                    Spacer(Modifier.height(16.dp))
                    CircularProgressIndicator(color = FlopramPalette.accent)
                }
                Spacer(Modifier.height(12.dp))
                Text("Group video is not supported yet — this is a voice call.", color = FlopramPalette.textSecondary, fontSize = 12.sp)
                Spacer(Modifier.height(12.dp))
                state.peers.forEach { peer ->
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 6.dp)) {
                        Box(
                            modifier = Modifier.size(36.dp).clip(CircleShape).background(FlopramPalette.elevatedSurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Filled.Person, contentDescription = null, tint = FlopramPalette.accent)
                        }
                        Spacer(Modifier.width(10.dp))
                        Text(peer.name, color = Color.White, fontSize = 15.sp, maxLines = 1)
                        Spacer(Modifier.weight(1f))
                        Text(
                            if (peer.connected) "Connected" else "Connecting…",
                            color = if (peer.connected) FlopramPalette.success else FlopramPalette.textSecondary,
                            fontSize = 12.sp,
                        )
                    }
                }
                if (state.joined && state.peers.isEmpty()) {
                    Text("You are the only one here so far.", color = FlopramPalette.textSecondary, fontSize = 13.sp)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { engine.toggleMute() }) {
                Icon(
                    if (state.muted) Icons.Filled.MicOff else Icons.Filled.Mic,
                    contentDescription = null, tint = FlopramPalette.accent,
                )
                Spacer(Modifier.width(6.dp))
                Text(if (state.muted) "Unmute" else "Mute", color = FlopramPalette.accent)
            }
        },
        dismissButton = {
            TextButton(onClick = { engine.leave(); onLeave() }) {
                Icon(Icons.Filled.CallEnd, contentDescription = null, tint = Color(0xFFFF5252))
                Spacer(Modifier.width(6.dp))
                Text("Leave", color = Color(0xFFFF5252))
            }
        },
        containerColor = FlopramPalette.surface,
        shape = RoundedCornerShape(18.dp),
    )
}
