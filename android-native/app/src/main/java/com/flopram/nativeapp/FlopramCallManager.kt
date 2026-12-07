package com.flopram.nativeapp

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.core.content.ContextCompat
import io.socket.client.IO
import io.socket.client.Socket
import io.socket.emitter.Emitter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraEnumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.SurfaceViewRenderer
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule
import java.util.ArrayDeque
import java.util.concurrent.TimeUnit

internal enum class NativeCallPhase { INCOMING, OUTGOING, CONNECTING, CONNECTED, ENDED, FAILED }

internal data class NativeCallUiState(
    val callId: String = "",
    val chatId: String = "",
    val peerId: String,
    val peerName: String,
    val peerAvatar: String?,
    val media: CallMediaType,
    val incoming: Boolean,
    val phase: NativeCallPhase,
    val answered: Boolean = false,
    val connectedAtMillis: Long? = null,
    val muted: Boolean = false,
    val videoEnabled: Boolean = true,
    val speakerOn: Boolean = false,
    val needsAudioPermission: Boolean = false,
    val needsCameraPermission: Boolean = false,
    val autoAccept: Boolean = false,
    val message: String? = null,
    val endedReason: String? = null
)

/**
 * Real WebRTC calling over the same Socket.IO signalling protocol as the web
 * client. The engine owns the peer connection and the media tracks; Compose
 * only renders the state and attaches SurfaceViewRenderers.
 */
internal object FlopramCallManager {
    private const val TAG = "FlopramCall"
    private const val STREAM_ID = "flopram-stream"
    private const val RING_TIMEOUT_MS = 45_000L
    private const val MAX_QUEUED_SIGNALS = 80
    private const val MAX_PENDING_ICE_CANDIDATES = 128

    private val mainHandler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val httpClient = NativeNetwork.clientBuilder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val _state = MutableStateFlow<NativeCallUiState?>(null)
    val state: StateFlow<NativeCallUiState?> = _state.asStateFlow()

    private var appContext: Context? = null
    private var socket: Socket? = null
    private var socketConnecting = false
    private var initialized = false

    private var factory: PeerConnectionFactory? = null
    private var factoryEglBase: EglBase? = null
    private var audioDeviceModule: JavaAudioDeviceModule? = null
    private var peerConnection: PeerConnection? = null
    private var localAudioTrack: AudioTrack? = null
    private var localVideoTrack: VideoTrack? = null
    private var localVideoSource: VideoSource? = null
    private var audioSource: AudioSource? = null
    private var videoCapturer: CameraVideoCapturer? = null
    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var remoteVideoTrack: VideoTrack? = null
    private var localRenderer: SurfaceViewRenderer? = null
    private var remoteRenderer: SurfaceViewRenderer? = null

    private var pendingOffer: SessionDescription? = null
    private var pendingAnswer: SessionDescription? = null
    private var remoteDescriptionSet = false
    // ICE can arrive before the matching incoming-call event or before the peer connection exists.
    // Keep the sender with each candidate so early traffic from another peer cannot leak into this call.
    private val pendingCandidates = mutableListOf<Pair<String, IceCandidate>>()
    private val queuedSignals = ArrayDeque<Pair<String, JSONObject>>()
    private val declinedIncomingCallIds = linkedSetOf<String>()

    private var ringtone: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var callTimeoutJob: Job? = null
    private var callServiceStarted = false

    private var speakerOn = false
    private var muted = false
    private var videoEnabled = true
    private var callGeneration = 0

    private val active: Boolean
        get() = _state.value.let { it != null && it.phase != NativeCallPhase.ENDED && it.phase != NativeCallPhase.FAILED }

    fun initialize(context: Context) {
        appContext = context.applicationContext
        if (!initialized) {
            initialized = true
            ensureSocket()
        } else {
            ensureSocket()
        }
    }

    fun shutdown() {
        if (active) finishLocally("Signed out", emitEnd = true)
        _state.value = null
        stopRinging()
        cleanupMedia()
        abandonAudioFocus()
        stopCallService()
        disconnectSocket()
        runCatching { factory?.dispose() }
        runCatching { audioDeviceModule?.release() }
        runCatching { factoryEglBase?.release() }
        factory = null
        audioDeviceModule = null
        factoryEglBase = null
        initialized = false
        appContext = null
    }

    /** Places a call. [chatId] may be null for a contact; a direct chat is resolved first. */
    fun startCall(
        context: Context,
        chatId: String?,
        peerId: String,
        peerName: String,
        peerAvatar: String?,
        media: CallMediaType
    ) {
        if (active) return
        appContext = context.applicationContext
        initialize(context)
        queuedSignals.clear()
        callGeneration++
        speakerOn = media == CallMediaType.VIDEO
        muted = false
        videoEnabled = media == CallMediaType.VIDEO
        pendingOffer = null
        pendingAnswer = null
        remoteDescriptionSet = false
        pendingCandidates.clear()

        _state.value = NativeCallUiState(
            callId = "",
            chatId = chatId.orEmpty(),
            peerId = peerId,
            peerName = peerName.ifBlank { "Flopram user" },
            peerAvatar = peerAvatar,
            media = media,
            incoming = false,
            phase = NativeCallPhase.OUTGOING,
            speakerOn = speakerOn,
            videoEnabled = videoEnabled
        )

        if (missingPermissions()) return
        beginOutgoing()
    }

    fun accept(context: Context) {
        val current = _state.value ?: return
        if (!current.incoming || current.phase != NativeCallPhase.INCOMING) return
        appContext = context.applicationContext
        initialize(context)
        if (missingPermissions()) return
        val offer = pendingOffer
        if (offer == null) {
            fail("The call offer is missing. Ask the caller to try again.")
            return
        }

        _state.value = current.copy(
            phase = NativeCallPhase.CONNECTING,
            answered = true,
            needsAudioPermission = false,
            needsCameraPermission = false,
            message = null
        )
        stopRinging()
        callTimeoutJob?.cancel()
        val generation = callGeneration

        try {
            prepareMedia()
            createPeerConnection()
            requestAudioFocus()
            startCallService()
            val pc = peerConnection ?: error("Peer connection unavailable")
            pc.setRemoteDescription(observerFor(
                onSet = {
                    remoteDescriptionSet = true
                    flushCandidates()
                    pc.createAnswer(observerFor(
                        onCreate = { answer ->
                            pc.setLocalDescription(observerFor(
                                onSet = {
                                    if (generation == callGeneration && active) {
                                        val signal = JSONObject()
                                            .put("type", "answer")
                                            .put("sdp", answer.description)
                                        emit(
                                            "accept-call",
                                            JSONObject()
                                                .put("chatId", current.chatId)
                                                .put("callerId", current.peerId)
                                                .put("callId", current.callId)
                                                .put("signalData", signal)
                                        )
                                    }
                                }
                            ), answer)
                        }
                    ), MediaConstraints())
                }
            ), offer)
        } catch (error: Exception) {
            Log.w(TAG, "Could not answer call", error)
            fail("Could not answer the call. Check your connection and try again.")
        }
    }

    fun decline() {
        val current = _state.value ?: return
        if (!active) return
        if (current.incoming) {
            val payload = JSONObject()
                .put("chatId", current.chatId)
                .put("callerId", current.peerId)
            if (current.callId.isNotBlank()) payload.put("callId", current.callId)
            emit("decline-call", payload)
            finishLocally("Call declined", emitEnd = false)
        } else {
            finishLocally("Call cancelled", emitEnd = true)
        }
    }

    fun end() {
        val current = _state.value ?: return
        if (!active) return
        if (current.phase == NativeCallPhase.INCOMING) {
            decline()
        } else {
            finishLocally("Call ended", emitEnd = true)
        }
    }

    /** Called by the ongoing-call notification's End action. */
    fun endFromNotification(context: Context) {
        appContext = context.applicationContext
        end()
    }

    fun dismiss() {
        val current = _state.value ?: return
        if (current.phase == NativeCallPhase.ENDED || current.phase == NativeCallPhase.FAILED) {
            _state.value = null
        }
    }

    fun toggleMute() {
        val current = _state.value ?: return
        muted = !muted
        localAudioTrack?.setEnabled(!muted)
        _state.value = current.copy(muted = muted)
    }

    fun toggleVideo() {
        val current = _state.value ?: return
        if (current.media != CallMediaType.VIDEO) return
        videoEnabled = !videoEnabled
        localVideoTrack?.setEnabled(videoEnabled)
        _state.value = current.copy(videoEnabled = videoEnabled)
    }

    fun toggleSpeaker() {
        val current = _state.value ?: return
        speakerOn = !speakerOn
        audioManager?.let { routeCommunicationAudio(it, speakerOn) }
        _state.value = current.copy(speakerOn = speakerOn)
    }

    fun switchCamera() {
        val capturer = videoCapturer as? CameraVideoCapturer ?: return
        runCatching {
            capturer.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
                override fun onCameraSwitchDone(isFrontFacing: Boolean) {}
                override fun onCameraSwitchError(errorDescription: String?) {
                    Log.w(TAG, "Camera switch failed: $errorDescription")
                }
            })
        }
    }

    fun onPermissionResult(audioGranted: Boolean, cameraGranted: Boolean) {
        val current = _state.value ?: return
        if (!audioGranted) {
            fail("Microphone permission is required for calls.")
            return
        }
        if (current.media == CallMediaType.VIDEO && !cameraGranted) {
            fail("Camera permission is required for video calls.")
            return
        }
        _state.value = current.copy(
            needsAudioPermission = false,
            needsCameraPermission = false
        )
        if (current.incoming) {
            if (current.autoAccept) accept(appContext ?: return)
        } else if (current.phase == NativeCallPhase.OUTGOING || current.phase == NativeCallPhase.CONNECTING) {
            beginOutgoing()
        }
    }

    fun attachLocalRenderer(renderer: SurfaceViewRenderer) {
        if (localRenderer !== renderer) {
            localRenderer?.let { old -> runCatching { localVideoTrack?.removeSink(old) } }
        }
        localRenderer = renderer
        localVideoTrack?.let { track ->
            runCatching { track.addSink(renderer) }
        }
    }

    fun detachLocalRenderer(renderer: SurfaceViewRenderer) {
        if (localRenderer === renderer) localRenderer = null
        runCatching { localVideoTrack?.removeSink(renderer) }
    }

    fun attachRemoteRenderer(renderer: SurfaceViewRenderer) {
        if (remoteRenderer !== renderer) {
            remoteRenderer?.let { old -> runCatching { remoteVideoTrack?.removeSink(old) } }
        }
        remoteRenderer = renderer
        remoteVideoTrack?.let { track ->
            runCatching { track.addSink(renderer) }
        }
    }

    fun detachRemoteRenderer(renderer: SurfaceViewRenderer) {
        if (remoteRenderer === renderer) remoteRenderer = null
        runCatching { remoteVideoTrack?.removeSink(renderer) }
    }

    // ---------------------------------------------------------------- intents

    fun handleCallIntent(context: Context, intent: Intent?): Boolean {
        if (intent == null) return false
        if (!intent.getBooleanExtra(FlopramNotifications.EXTRA_INCOMING_CALL, false)) return false
        appContext = context.applicationContext
        initialize(context)
        val signalJson = intent.getStringExtra(FlopramNotifications.EXTRA_SIGNAL_DATA)
        val payload = JSONObject().apply {
            put("callId", intent.getStringExtra(FlopramNotifications.EXTRA_CALL_ID).orEmpty())
            put("chatId", intent.getStringExtra(FlopramNotifications.EXTRA_CHAT_ID).orEmpty())
            put("callerId", intent.getStringExtra(FlopramNotifications.EXTRA_CALLER_ID).orEmpty())
            put("callerName", intent.getStringExtra(FlopramNotifications.EXTRA_CALLER_NAME).orEmpty())
            put("callerAvatar", intent.getStringExtra(FlopramNotifications.EXTRA_CALLER_AVATAR).orEmpty())
            put("type", intent.getStringExtra(FlopramNotifications.EXTRA_CALL_TYPE).orEmpty())
            if (!signalJson.isNullOrBlank()) {
                runCatching { put("signalData", JSONObject(signalJson)) }
            }
        }
        handleIncoming(
            payload,
            autoAnswer = intent.getBooleanExtra(FlopramNotifications.EXTRA_AUTO_ANSWER, false)
        )
        intent.removeExtra(FlopramNotifications.EXTRA_INCOMING_CALL)
        intent.removeExtra(FlopramNotifications.EXTRA_AUTO_ANSWER)
        intent.removeExtra(FlopramNotifications.EXTRA_SIGNAL_DATA)
        intent.removeExtra(FlopramNotifications.EXTRA_CALL_ID)
        intent.removeExtra(FlopramNotifications.EXTRA_CHAT_ID)
        intent.removeExtra(FlopramNotifications.EXTRA_CALLER_ID)
        intent.removeExtra(FlopramNotifications.EXTRA_CALLER_NAME)
        intent.removeExtra(FlopramNotifications.EXTRA_CALLER_AVATAR)
        intent.removeExtra(FlopramNotifications.EXTRA_CALL_TYPE)
        return true
    }

    /** Used by the background service while the app is visible. */
    fun handleIncomingFromService(payload: JSONObject): Boolean {
        if (!AppVisibility.foreground) return false
        if (appContext == null) return false
        // The service's socket callbacks run on its own thread. All media and
        // StateFlow work must stay on the main thread.
        mainHandler.post { handleIncoming(payload, autoAnswer = false) }
        return true
    }

    fun handleEndedFromService(payload: JSONObject) {
        mainHandler.post {
            if (!active) return@post
            val current = _state.value ?: return@post
            val remoteUserId = payload.optString("userId")
                .takeIf { it.isNotBlank() && it != "null" }
            // The socket is account-wide. Ignore end events for another peer or
            // an older call with the same peer.
            if (remoteUserId != null && remoteUserId != current.peerId) return@post
            val eventCallId = payload.optString("callId")
                .takeIf { it.isNotBlank() && it != "null" }
            if (eventCallId != null && current.callId.isNotBlank() && eventCallId != current.callId) return@post
            val declined = payload.optBoolean("declined", false)
            val reason = when {
                declined -> "Call declined"
                current.incoming && current.phase != NativeCallPhase.CONNECTED -> "Missed call"
                else -> "Call ended"
            }
            finishLocally(reason, emitEnd = false)
        }
    }

    fun handleMissedFromService(payload: JSONObject) {
        mainHandler.post {
            if (!active) return@post
            val current = _state.value ?: return@post
            val callerId = payload.optString("callerId")
                .takeIf { it.isNotBlank() && it != "null" }
            if (callerId != null && callerId != current.peerId) return@post
            val eventCallId = payload.optString("callId")
                .takeIf { it.isNotBlank() && it != "null" }
            if (eventCallId != null && current.callId.isNotBlank() && eventCallId != current.callId) return@post
            finishLocally("Missed call", emitEnd = false)
        }
    }

    // ------------------------------------------------------------- signalling

    private fun ensureSocket() {
        val context = appContext ?: return
        val token = runCatching {
            secureSessionPreferences(context).getString("access_token", null)
        }.getOrNull()
        if (token.isNullOrBlank()) return

        val existing = socket
        if (existing != null) {
            if (!existing.connected()) {
                socketConnecting = true
                runCatching { existing.connect() }
            }
            return
        }
        if (socketConnecting) return
        socketConnecting = true

        val socketHttpClient = NativeNetwork.clientBuilder().build()
        val options = IO.Options().apply {
            callFactory = socketHttpClient
            webSocketFactory = socketHttpClient
            reconnection = true
            reconnectionDelay = 1_000
            reconnectionDelayMax = 5_000
            timeout = 20_000
            auth = mapOf(
                "token" to token,
                "client" to "android",
                "calls" to "true"
            )
        }
        val newSocket = try {
            IO.socket(BuildConfig.SOCKET_BASE_URL, options)
        } catch (error: Exception) {
            socketConnecting = false
            Log.w(TAG, "Could not create call signalling socket", error)
            if (active) fail("Could not connect to calling. Check your network and try again.")
            return
        }

        newSocket.on(Socket.EVENT_CONNECT, Emitter.Listener {
            socketConnecting = false
            flushQueuedSignals()
        })
        newSocket.on(Socket.EVENT_DISCONNECT, Emitter.Listener {
            socketConnecting = false
        })
        newSocket.on(Socket.EVENT_CONNECT_ERROR, Emitter.Listener { args ->
            socketConnecting = false
            val detail = args.firstOrNull()?.toString().orEmpty()
            Log.w(TAG, "Call signalling connection failed: $detail")
            if (detail.contains("Invalid token", true) ||
                detail.contains("Authentication required", true) ||
                detail.contains("session revoked", true)
            ) {
                if (active) fail("Calling session expired. Sign in again.")
            }
        })
        newSocket.on("incoming-call", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            // In the background the notification service owns the alert; the
            // Answer intent rebuilds the call from its extras. Handling the
            // same event here as well would ring twice and show a call screen
            // that is not attached to a visible activity.
            if (!AppVisibility.foreground) return@Listener
            mainHandler.post { handleIncoming(payload, autoAnswer = false) }
        })
        newSocket.on("call-ringing", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            mainHandler.post { handleCallRinging(payload) }
        })
        newSocket.on("call-accepted", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            mainHandler.post { handleCallAccepted(payload) }
        })
        newSocket.on("ice-candidate", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            mainHandler.post { handleRemoteIce(payload) }
        })
        newSocket.on("call-ended", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            mainHandler.post { handleEndedFromService(payload) }
        })
        newSocket.on("call-missed", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject ?: return@Listener
            mainHandler.post { handleMissedFromService(payload) }
        })
        newSocket.on("call-unavailable", Emitter.Listener {
            mainHandler.post {
                if (active) fail("They are offline right now. Try again later.")
            }
        })
        newSocket.on("call-error", Emitter.Listener { args ->
            val payload = args.firstOrNull() as? JSONObject
            val message = payload?.optString("error").orEmpty().ifBlank { "The call could not be placed." }
            mainHandler.post {
                if (active) fail(message)
            }
        })

        socket = newSocket
        newSocket.connect()
    }

    private fun disconnectSocket() {
        val current = socket
        socket = null
        socketConnecting = false
        if (current != null) {
            runCatching { current.off() }
            runCatching { current.disconnect() }
        }
        queuedSignals.clear()
    }

    private fun emit(event: String, payload: JSONObject) {
        val current = socket
        if (current?.connected() == true) {
            current.emit(event, payload)
            return
        }
        if (queuedSignals.size >= MAX_QUEUED_SIGNALS) queuedSignals.removeFirst()
        queuedSignals.addLast(event to payload)
        ensureSocket()
    }

    private fun flushQueuedSignals() {
        val current = socket ?: return
        while (queuedSignals.isNotEmpty() && current.connected()) {
            val (event, payload) = queuedSignals.removeFirst()
            runCatching { current.emit(event, payload) }
        }
    }

    private fun handleIncoming(payload: JSONObject, autoAnswer: Boolean) {
        val context = appContext ?: return
        if (declineIncomingIfDisabled(context, payload)) return
        val callId = payload.optString("callId")
        val existing = _state.value
        if (existing != null && existing.phase != NativeCallPhase.ENDED && existing.phase != NativeCallPhase.FAILED) {
            if (existing.callId.isNotBlank() && existing.callId == callId && existing.incoming) {
                // The notification's Answer action can arrive after this
                // process already created the incoming state from its own
                // signalling socket.
                if (autoAnswer && existing.phase == NativeCallPhase.INCOMING) accept(context)
                return
            }
            declineIncoming(payload)
            return
        }

        val callerId = payload.optString("callerId")
        val chatId = payload.optString("chatId")
        if (callerId.isBlank() || chatId.isBlank()) return

        val signal = payload.optJSONObject("signalData")
        queuedSignals.clear()
        callGeneration++
        pendingOffer = parseSignal(signal)
        remoteDescriptionSet = false
        // Preserve candidates that arrived just before incoming-call, but only
        // those from this caller. The queue is capped while no call is active.
        pendingCandidates.removeAll { (senderId, _) ->
            senderId.isNotBlank() && senderId != callerId
        }
        speakerOn = payload.optString("type") == "video"
        muted = false
        videoEnabled = payload.optString("type") == "video"

        _state.value = NativeCallUiState(
            callId = callId,
            chatId = chatId,
            peerId = callerId,
            peerName = payload.optString("callerName").ifBlank { "Flopram user" },
            peerAvatar = payload.optString("callerAvatar").takeIf { it.isNotBlank() && it != "null" },
            media = if (payload.optString("type") == "video") CallMediaType.VIDEO else CallMediaType.VOICE,
            incoming = true,
            phase = NativeCallPhase.INCOMING,
            speakerOn = speakerOn,
            videoEnabled = videoEnabled,
            autoAccept = autoAnswer
        )

        FlopramNotifications.cancelActiveCall(context)
        startRinging()
        startTimeout(RING_TIMEOUT_MS) {
            if (_state.value?.phase == NativeCallPhase.INCOMING) {
                decline()
            }
        }
        if (autoAnswer) accept(context)
    }

    /**
     * Shared by the activity and background notification service. Incoming-call
     * can arrive on both sockets, so disabled calls must emit only one decline.
     */
    fun declineIncomingIfDisabled(context: Context, payload: JSONObject): Boolean {
        if (NotificationPreferences.callsEnabled(context)) return false
        val callId = payload.optString("callId").ifBlank {
            payload.optString("chatId") + ":" + payload.optString("callerId")
        }
        synchronized(declinedIncomingCallIds) {
            if (!declinedIncomingCallIds.add(callId)) return true
            while (declinedIncomingCallIds.size > 128) {
                val first = declinedIncomingCallIds.firstOrNull() ?: break
                declinedIncomingCallIds.remove(first)
            }
        }
        declineIncoming(payload)
        return true
    }

    private fun declineIncoming(payload: JSONObject) {
        val chatId = payload.optString("chatId")
        val callerId = payload.optString("callerId")
        if (chatId.isBlank() || callerId.isBlank()) return
        val decline = JSONObject().put("chatId", chatId).put("callerId", callerId)
        val callId = payload.optString("callId")
        if (callId.isNotBlank()) decline.put("callId", callId)
        emit("decline-call", decline)
    }

    private fun handleCallRinging(payload: JSONObject) {
        val current = _state.value ?: return
        if (current.incoming || !active) return
        val calleeId = payload.optString("calleeId")
        val chatId = payload.optString("chatId")
        if (calleeId.isNotBlank() && calleeId != current.peerId) return
        if (chatId.isNotBlank() && current.chatId.isNotBlank() && chatId != current.chatId) return
        val callId = payload.optString("callId")
        if (callId.isBlank()) return
        _state.value = current.copy(callId = callId)
    }

    private fun handleCallAccepted(payload: JSONObject) {
        val current = _state.value ?: return
        if (current.incoming || !active) return
        val acceptedCallId = payload.optString("callId")
        if (acceptedCallId.isNotBlank() && current.callId.isNotBlank() && acceptedCallId != current.callId) return
        val answer = parseSignal(payload.optJSONObject("signalData")) ?: run {
            fail("The call answer was invalid.")
            return
        }
        _state.value = current.copy(phase = NativeCallPhase.CONNECTING, answered = true, message = null)
        val pc = peerConnection
        // The callee can answer before createOffer/setLocalDescription finishes.
        // Queue the one-shot answer instead of silently dropping it.
        if (pc == null || pc.signalingState() != PeerConnection.SignalingState.HAVE_LOCAL_OFFER) {
            pendingAnswer = answer
            return
        }
        callTimeoutJob?.cancel()
        startTimeout(45_000L) {
            if (active && _state.value?.phase != NativeCallPhase.CONNECTED) {
                finishLocally("Could not connect", emitEnd = true)
            }
        }
        applyRemoteAnswer(pc, answer)
    }

    private fun applyPendingAnswer() {
        val answer = pendingAnswer ?: return
        val pc = peerConnection ?: return
        if (pc.signalingState() != PeerConnection.SignalingState.HAVE_LOCAL_OFFER) return
        pendingAnswer = null
        applyRemoteAnswer(pc, answer)
    }

    private fun applyRemoteAnswer(pc: PeerConnection, answer: SessionDescription) {
        pc.setRemoteDescription(observerFor(
            onSet = {
                remoteDescriptionSet = true
                flushCandidates()
            }
        ), answer)
    }

    private fun handleRemoteIce(payload: JSONObject) {
        val candidate = payload.optJSONObject("candidate") ?: return
        val sdp = candidate.optString("candidate")
        if (sdp.isBlank()) return
        val senderId = payload.optString("fromUserId")
            .takeIf { it.isNotBlank() && it != "null" }
            .orEmpty()
        val current = _state.value
        if (current != null && senderId.isNotBlank() && senderId != current.peerId) return

        val ice = IceCandidate(
            candidate.optString("sdpMid").takeIf { it.isNotBlank() },
            candidate.optInt("sdpMLineIndex", 0),
            sdp
        )
        val pc = peerConnection
        if (pc == null || !remoteDescriptionSet) {
            if (pendingCandidates.size >= MAX_PENDING_ICE_CANDIDATES) {
                pendingCandidates.removeAt(0)
            }
            pendingCandidates.add(senderId to ice)
        } else {
            runCatching { pc.addIceCandidate(ice) }
        }
    }

    private fun flushCandidates() {
        val pc = peerConnection ?: return
        val peerId = _state.value?.peerId.orEmpty()
        pendingCandidates.forEach { (senderId, candidate) ->
            if (senderId.isBlank() || senderId == peerId) {
                runCatching { pc.addIceCandidate(candidate) }
            }
        }
        pendingCandidates.clear()
    }

    // ---------------------------------------------------------------- outgoing

    private fun beginOutgoing() {
        val current = _state.value ?: return
        if (current.incoming) return
        if (current.phase != NativeCallPhase.OUTGOING && current.phase != NativeCallPhase.CONNECTING) return
        if (peerConnection != null) return
        val context = appContext ?: return

        if (current.chatId.isBlank()) {
            _state.value = current.copy(message = "Preparing call…")
            val generation = callGeneration
            scope.launch {
                val token = runCatching {
                    secureSessionPreferences(context).getString("access_token", null)
                }.getOrNull()
                val chatId = if (token.isNullOrBlank()) null else resolveDirectChat(token, current.peerId)
                if (generation != callGeneration || !active) return@launch
                if (chatId.isNullOrBlank()) {
                    fail("Could not start the call. Check your connection and try again.")
                    return@launch
                }
                _state.value = _state.value?.copy(chatId = chatId, message = null)
                beginOutgoing()
            }
            return
        }

        _state.value = current.copy(phase = NativeCallPhase.CONNECTING, message = null)
        val generation = callGeneration
        try {
            prepareMedia()
            createPeerConnection()
            requestAudioFocus()
            startCallService()
            val pc = peerConnection ?: error("Peer connection unavailable")
            pc.createOffer(observerFor(
                onCreate = { offer ->
                    pc.setLocalDescription(observerFor(
                        onSet = {
                            if (generation == callGeneration && active) {
                                applyPendingAnswer()
                                val signal = JSONObject()
                                    .put("type", "offer")
                                    .put("sdp", offer.description)
                                emit(
                                    "call-user",
                                    JSONObject()
                                        .put("chatId", current.chatId)
                                        .put("calleeId", current.peerId)
                                        .put("type", if (current.media == CallMediaType.VIDEO) "video" else "voice")
                                        .put("signalData", signal)
                                )
                                startTimeout(RING_TIMEOUT_MS) {
                                    if (active && _state.value?.phase != NativeCallPhase.CONNECTED) {
                                        finishLocally("No answer", emitEnd = true)
                                    }
                                }
                            }
                        }
                    ), offer)
                }
            ), MediaConstraints())
        } catch (error: Exception) {
            Log.w(TAG, "Could not place call", error)
            fail("Could not start the call. Check permissions and your connection.")
        }
    }

    private suspend fun resolveDirectChat(token: String, peerId: String): String? = withContext(Dispatchers.IO) {
        runCatching {
            val body = JSONObject()
                .put("participantId", peerId)
                .put("isGroup", false)
                .toString()
                .toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url(BuildConfig.API_BASE_URL + "chats")
                .header("Authorization", "Bearer $token")
                .header("X-Device-Type", "mobile")
                .post(body)
                .build()
            httpClient.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (!response.isSuccessful) return@use null
                JSONObject(raw.ifBlank { "{}" }).optString("id").takeIf { it.isNotBlank() }
            }
        }.getOrNull()
    }

    // ------------------------------------------------------------------ media

    private fun prepareMedia() {
        val context = appContext ?: error("No application context")
        val media = _state.value?.media ?: CallMediaType.VOICE
        val pcFactory = ensureFactory(context)

        if (localAudioTrack == null) {
            audioSource = pcFactory.createAudioSource(MediaConstraints())
            localAudioTrack = pcFactory.createAudioTrack("flopram-audio", audioSource)
        }
        if (media == CallMediaType.VIDEO && localVideoTrack == null) {
            val capturer = createCameraCapturer(context)
                ?: error("No camera is available on this device")
            val helper = SurfaceTextureHelper.create(
                "FlopramCapture",
                factoryEglBase?.eglBaseContext
            )
            val source = pcFactory.createVideoSource(capturer.isScreencast)
            capturer.initialize(helper, context, source.capturerObserver)
            capturer.startCapture(1280, 720, 30)
            videoCapturer = capturer
            surfaceTextureHelper = helper
            localVideoSource = source
            localVideoTrack = pcFactory.createVideoTrack("flopram-video", source)
            localVideoTrack?.setEnabled(videoEnabled)
        }
        localAudioTrack?.setEnabled(!muted)
    }

    private fun ensureFactory(context: Context): PeerConnectionFactory {
        factory?.let { return it }
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context)
                .setEnableInternalTracer(false)
                .createInitializationOptions()
        )
        val egl = EglBase.create()
        factoryEglBase = egl
        val adm = JavaAudioDeviceModule.builder(context)
            .setUseHardwareAcousticEchoCanceler(JavaAudioDeviceModule.isBuiltInAcousticEchoCancelerSupported())
            .setUseHardwareNoiseSuppressor(JavaAudioDeviceModule.isBuiltInNoiseSuppressorSupported())
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .createAudioDeviceModule()
        audioDeviceModule = adm
        val created = PeerConnectionFactory.builder()
            .setOptions(PeerConnectionFactory.Options())
            .setAudioDeviceModule(adm)
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
            .createPeerConnectionFactory()
        factory = created
        return created
    }

    private fun createCameraCapturer(context: Context): CameraVideoCapturer? {
        val enumerator: CameraEnumerator = if (Camera2Enumerator.isSupported(context)) {
            Camera2Enumerator(context)
        } else {
            Camera1Enumerator(true)
        }
        val names = enumerator.getDeviceNames()
        val front = names.firstOrNull { enumerator.isFrontFacing(it) }
            ?: names.firstOrNull { enumerator.isBackFacing(it) }
            ?: names.firstOrNull()
            ?: return null
        return enumerator.createCapturer(front, null)
    }

    private fun createPeerConnection() {
        val pcFactory = factory ?: error("Peer connection factory unavailable")
        val config = PeerConnection.RTCConfiguration(defaultIceServers()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            // The account privacy switch is a real relay-only policy: host and
            // server-reflexive candidates are omitted so the peer cannot learn
            // this device's IP address.
            iceTransportsType = if (protectIpInCalls()) {
                PeerConnection.IceTransportsType.RELAY
            } else {
                PeerConnection.IceTransportsType.ALL
            }
            enableCpuOveruseDetection = true
        }
        val pc = pcFactory.createPeerConnection(config, peerConnectionObserver)
            ?: error("Could not create the peer connection")
        peerConnection = pc
        localAudioTrack?.let { pc.addTrack(it, listOf(STREAM_ID)) }
        localVideoTrack?.let { pc.addTrack(it, listOf(STREAM_ID)) }
    }

    private fun defaultIceServers(): List<PeerConnection.IceServer> = listOf(
        stun("stun:stun.l.google.com:19302"),
        stun("stun:stun1.l.google.com:19302"),
        stun("stun:stun.relay.metered.ca:80"),
        turn("turn:openrelay.metered.ca:80"),
        turn("turn:openrelay.metered.ca:443"),
        turn("turn:openrelay.metered.ca:443?transport=tcp")
    )

    private fun protectIpInCalls(): Boolean {
        val context = appContext ?: return false
        return runCatching {
            secureSessionPreferences(context).getBoolean("privacy_protect_ip", false)
        }.getOrDefault(false)
    }

    private fun stun(url: String): PeerConnection.IceServer =
        PeerConnection.IceServer.builder(url).createIceServer()

    private fun turn(url: String): PeerConnection.IceServer =
        PeerConnection.IceServer.builder(url)
            .setUsername("openrelayproject")
            .setPassword("openrelayproject")
            .createIceServer()

    private val peerConnectionObserver = object : PeerConnection.Observer {
        override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
            mainHandler.post {
                when (state) {
                    PeerConnection.IceConnectionState.CONNECTED,
                    PeerConnection.IceConnectionState.COMPLETED -> markConnected()
                    PeerConnection.IceConnectionState.FAILED -> {
                        if (active) finishLocally("Connection lost", emitEnd = true)
                    }
                    else -> {}
                }
            }
        }
        override fun onIceConnectionReceivingChange(receiving: Boolean) {}
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
        override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>?) {}
        override fun onAddStream(stream: MediaStream?) {}
        override fun onRemoveStream(stream: MediaStream?) {}
        override fun onDataChannel(channel: org.webrtc.DataChannel?) {}
        override fun onRenegotiationNeeded() {}

        override fun onIceCandidate(candidate: IceCandidate?) {
            val ice = candidate ?: return
            val current = _state.value ?: return
            if (current.peerId.isBlank()) return
            val json = JSONObject()
                .put("candidate", ice.sdp)
                .put("sdpMid", ice.sdpMid ?: JSONObject.NULL)
                .put("sdpMLineIndex", ice.sdpMLineIndex)
            emit(
                "ice-candidate",
                JSONObject()
                    .put("targetUserId", current.peerId)
                    .put("candidate", json)
            )
        }

        override fun onTrack(transceiver: RtpTransceiver?) {
            val track = transceiver?.receiver?.track()
            if (track is VideoTrack) attachRemoteTrack(track)
        }

        override fun onAddTrack(receiver: RtpReceiver?, streams: Array<MediaStream>?) {
            val track = receiver?.track()
            if (track is VideoTrack) attachRemoteTrack(track)
        }

        override fun onConnectionChange(newState: PeerConnection.PeerConnectionState?) {
            mainHandler.post {
                when (newState) {
                    PeerConnection.PeerConnectionState.CONNECTED -> markConnected()
                    PeerConnection.PeerConnectionState.FAILED -> {
                        if (active) finishLocally("Connection lost", emitEnd = true)
                    }
                    else -> {}
                }
            }
        }
    }

    private fun attachRemoteTrack(track: VideoTrack) {
        mainHandler.post {
            if (remoteVideoTrack !== track) {
                remoteRenderer?.let { old -> runCatching { remoteVideoTrack?.removeSink(old) } }
            }
            remoteVideoTrack = track
            remoteRenderer?.let { renderer -> runCatching { track.addSink(renderer) } }
        }
    }

    private fun markConnected() {
        val current = _state.value ?: return
        if (!active) return
        if (current.phase == NativeCallPhase.CONNECTED) return
        callTimeoutJob?.cancel()
        stopRinging()
        _state.value = current.copy(
            phase = NativeCallPhase.CONNECTED,
            answered = true,
            connectedAtMillis = System.currentTimeMillis(),
            message = null
        )
        startCallService()
    }

    private fun finishLocally(reason: String, emitEnd: Boolean) {
        val current = _state.value ?: return
        if (current.phase == NativeCallPhase.ENDED || current.phase == NativeCallPhase.FAILED) return
        callGeneration++
        val duration = current.connectedAtMillis?.let {
            ((System.currentTimeMillis() - it) / 1000L).toInt().coerceAtLeast(0)
        } ?: 0
        if (emitEnd && current.chatId.isNotBlank() && current.peerId.isNotBlank()) {
            emit(
                "end-call",
                JSONObject()
                    .put("chatId", current.chatId)
                    .put("calleeId", current.peerId)
                    .put("callId", current.callId)
                    .put("duration", duration)
            )
        }
        callTimeoutJob?.cancel()
        cleanupMedia()
        stopRinging()
        abandonAudioFocus()
        stopCallService()
        _state.value = current.copy(
            phase = NativeCallPhase.ENDED,
            muted = false,
            videoEnabled = false,
            needsAudioPermission = false,
            needsCameraPermission = false,
            message = null,
            endedReason = reason
        )
    }

    private fun fail(message: String) {
        val current = _state.value
        if (current?.phase == NativeCallPhase.ENDED || current?.phase == NativeCallPhase.FAILED) return
        callGeneration++
        callTimeoutJob?.cancel()
        cleanupMedia()
        stopRinging()
        abandonAudioFocus()
        stopCallService()
        _state.value = (current ?: NativeCallUiState(
            peerId = "",
            peerName = "Flopram",
            peerAvatar = null,
            media = CallMediaType.VOICE,
            incoming = false,
            phase = NativeCallPhase.FAILED
        )).copy(
            phase = NativeCallPhase.FAILED,
            needsAudioPermission = false,
            needsCameraPermission = false,
            message = message,
            endedReason = message
        )
    }

    private fun cleanupMedia() {
        remoteRenderer?.let { renderer -> runCatching { remoteVideoTrack?.removeSink(renderer) } }
        localRenderer?.let { renderer -> runCatching { localVideoTrack?.removeSink(renderer) } }
        remoteVideoTrack = null

        runCatching { peerConnection?.close() }
        runCatching { peerConnection?.dispose() }
        peerConnection = null

        runCatching { videoCapturer?.stopCapture() }
        runCatching { videoCapturer?.dispose() }
        videoCapturer = null
        runCatching { surfaceTextureHelper?.dispose() }
        surfaceTextureHelper = null
        runCatching { localVideoTrack?.dispose() }
        localVideoTrack = null
        runCatching { localVideoSource?.dispose() }
        localVideoSource = null
        runCatching { localAudioTrack?.dispose() }
        localAudioTrack = null
        runCatching { audioSource?.dispose() }
        audioSource = null

        remoteDescriptionSet = false
        pendingOffer = null
        pendingCandidates.clear()
        muted = false
        videoEnabled = false
    }

    private fun missingPermissions(): Boolean {
        val context = appContext ?: return true
        val current = _state.value ?: return true
        val audioGranted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val cameraGranted = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        val needsAudio = !audioGranted
        val needsCamera = current.media == CallMediaType.VIDEO && !cameraGranted
        if (needsAudio || needsCamera) {
            _state.value = current.copy(
                needsAudioPermission = needsAudio,
                needsCameraPermission = needsCamera
            )
            return true
        }
        return false
    }

    // ------------------------------------------------------------- audio/ring

    private fun requestAudioFocus() {
        val context = appContext ?: return
        val manager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        audioManager = manager
        runCatching {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setAcceptsDelayedFocusGain(false)
                .setOnAudioFocusChangeListener { }
                .build()
            manager.requestAudioFocus(request)
            audioFocusRequest = request
            manager.mode = AudioManager.MODE_IN_COMMUNICATION
            routeCommunicationAudio(manager, speakerOn)
        }
    }

    private fun routeCommunicationAudio(manager: AudioManager, useSpeaker: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val wantedType = if (useSpeaker) android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else android.media.AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
            val device = manager.availableCommunicationDevices.firstOrNull { it.type == wantedType }
            if (device != null) {
                val routed = manager.setCommunicationDevice(device)
                if (!routed) Log.w(TAG, "Android rejected requested call audio route: $wantedType")
            } else if (!useSpeaker) {
                Log.w(TAG, "No built-in earpiece route; retaining Android's current communication route")
            }
        } else {
            @Suppress("DEPRECATION")
            manager.isSpeakerphoneOn = useSpeaker
        }
    }

    private fun abandonAudioFocus() {
        val manager = audioManager
        if (manager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                runCatching { manager.clearCommunicationDevice() }
            } else {
                @Suppress("DEPRECATION")
                runCatching { manager.isSpeakerphoneOn = false }
            }
            runCatching { manager.mode = AudioManager.MODE_NORMAL }
            val request = audioFocusRequest
            if (request != null) runCatching { manager.abandonAudioFocusRequest(request) }
        }
        audioFocusRequest = null
        audioManager = null
    }

    private fun startRinging() {
        stopRinging()
        val context = appContext ?: return
        val playRingtone = NotificationPreferences.ringtoneEnabled(context)
        val vibrateOnCall = NotificationPreferences.vibrationEnabled(context)
        if (playRingtone) {
            val manager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            manager?.let {
                audioManager = it
                runCatching {
                    it.mode = AudioManager.MODE_RINGTONE
                    it.isSpeakerphoneOn = true
                }
            }
            runCatching {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                if (uri != null) {
                    val player = MediaPlayer()
                    player.setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    player.setDataSource(context, uri)
                    player.isLooping = true
                    player.prepare()
                    player.start()
                    ringtone = player
                }
            }
        }
        if (vibrateOnCall) runCatching {
            val systemVibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
            if (systemVibrator != null && systemVibrator.hasVibrator()) {
                val pattern = longArrayOf(0, 700, 500, 700)
                systemVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
                vibrator = systemVibrator
            }
        }
    }

    private fun stopRinging() {
        runCatching { ringtone?.stop() }
        runCatching { ringtone?.release() }
        ringtone = null
        runCatching { vibrator?.cancel() }
        vibrator = null
        audioManager?.let { manager ->
            if (manager.mode == AudioManager.MODE_RINGTONE) {
                runCatching { manager.mode = AudioManager.MODE_NORMAL }
                runCatching { manager.isSpeakerphoneOn = false }
            }
        }
    }

    private fun startCallService() {
        val context = appContext ?: return
        if (callServiceStarted) return
        val current = _state.value ?: return
        FlopramCallService.start(
            context,
            current.peerName,
            current.media == CallMediaType.VIDEO
        )
        callServiceStarted = true
    }

    private fun stopCallService() {
        val context = appContext ?: return
        if (!callServiceStarted) return
        FlopramCallService.stop(context)
        callServiceStarted = false
    }

    private fun startTimeout(millis: Long, action: () -> Unit) {
        callTimeoutJob?.cancel()
        callTimeoutJob = scope.launch {
            delay(millis)
            action()
        }
    }

    // ------------------------------------------------------------------ utils

    private fun parseSignal(signal: JSONObject?): SessionDescription? {
        if (signal == null) return null
        val sdp = signal.optString("sdp")
        if (sdp.isBlank()) return null
        val type = when (signal.optString("type")) {
            "answer" -> SessionDescription.Type.ANSWER
            "pranswer" -> SessionDescription.Type.PRANSWER
            else -> SessionDescription.Type.OFFER
        }
        return SessionDescription(type, sdp)
    }

    private fun observerFor(
        onCreate: ((SessionDescription) -> Unit)? = null,
        onSet: (() -> Unit)? = null
    ): SdpObserver = object : SdpObserver {
        override fun onCreateSuccess(sdp: SessionDescription) {
            mainHandler.post { onCreate?.invoke(sdp) }
        }

        override fun onSetSuccess() {
            mainHandler.post { onSet?.invoke() }
        }

        override fun onCreateFailure(error: String?) {
            Log.w(TAG, "SDP create failed: $error")
            mainHandler.post { fail("The call could not be negotiated.") }
        }

        override fun onSetFailure(error: String?) {
            Log.w(TAG, "SDP set failed: $error")
            mainHandler.post { fail("The call could not be negotiated.") }
        }
    }
}
