package com.flopram.nativeapp

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer

@Composable
internal fun FlopramCallOverlay(onClosed: () -> Unit) {
    val context = LocalContext.current
    val call by FlopramCallManager.state.collectAsState()
    val current = call ?: return

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val audio = result[Manifest.permission.RECORD_AUDIO]
            ?: (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED)
        val camera = result[Manifest.permission.CAMERA]
            ?: (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED)
        FlopramCallManager.onPermissionResult(audio, camera)
    }

    LaunchedEffect(current.needsAudioPermission, current.needsCameraPermission, current.media) {
        if (current.needsAudioPermission || current.needsCameraPermission) {
            val missing = buildList {
                if (current.needsAudioPermission) add(Manifest.permission.RECORD_AUDIO)
                if (current.needsCameraPermission) add(Manifest.permission.CAMERA)
            }
            if (missing.isNotEmpty()) permissionLauncher.launch(missing.toTypedArray())
        }
    }

    BackHandler(enabled = current.phase != NativeCallPhase.ENDED && current.phase != NativeCallPhase.FAILED) {
        // A back press must not silently hang up a live call.
    }

    val close = {
        FlopramCallManager.dismiss()
        onClosed()
    }

    Box(
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).background(
            Brush.verticalGradient(listOf(Color(0xFF0B1427), Color(0xFF050811), Color(0xFF020409)))
        )
    ) {
        if (current.media == CallMediaType.VIDEO && current.phase == NativeCallPhase.CONNECTED) {
            RemoteVideoSurface(Modifier.fillMaxSize())
        }
        when (current.phase) {
            NativeCallPhase.ENDED, NativeCallPhase.FAILED -> EndedCallScreen(current, close)
            NativeCallPhase.INCOMING -> IncomingCallScreen(current)
            else -> ActiveCallScreen(current)
        }
    }
}

@Composable
private fun IncomingCallScreen(call: NativeCallUiState) {
    val context = LocalContext.current
    Column(
        Modifier.fillMaxSize().padding(horizontal = 28.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(Modifier.height(24.dp))
        Text(
            "INCOMING " + if (call.media == CallMediaType.VIDEO) "VIDEO CALL" else "VOICE CALL",
            color = FlopramPalette.textSecondary,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 2.sp
        )
        Spacer(Modifier.height(28.dp))
        CallAvatar(call.peerAvatar, call.peerName, 126)
        Spacer(Modifier.height(22.dp))
        Text(call.peerName, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        Spacer(Modifier.height(8.dp))
        Text(
            if (call.media == CallMediaType.VIDEO) "Flopram video call" else "Flopram voice call",
            color = FlopramPalette.textSecondary,
            fontSize = 15.sp
        )
        Spacer(Modifier.weight(1f))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
            CallControl(
                icon = Icons.Filled.CallEnd,
                label = "Decline",
                background = FlopramPalette.danger,
                tint = Color.White
            ) { FlopramCallManager.decline() }
            CallControl(
                icon = if (call.media == CallMediaType.VIDEO) Icons.Filled.Videocam else Icons.Filled.Call,
                label = "Accept",
                background = FlopramPalette.success,
                tint = Color.White
            ) { FlopramCallManager.accept(context) }
        }
        Spacer(Modifier.height(32.dp))
    }
}

@Composable
private fun ActiveCallScreen(call: NativeCallUiState) {
    var now by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(call.phase, call.connectedAtMillis) {
        while (call.phase == NativeCallPhase.CONNECTED) {
            now = System.currentTimeMillis()
            delay(1_000)
        }
    }
    val connectedSeconds = call.connectedAtMillis?.let {
        ((now - it) / 1000L).coerceAtLeast(0)
    } ?: 0L
    val isVideo = call.media == CallMediaType.VIDEO
    val videoConnected = isVideo && call.phase == NativeCallPhase.CONNECTED

    Box(Modifier.fillMaxSize()) {
        if (!videoConnected) {
            Column(
                Modifier.fillMaxSize().padding(horizontal = 28.dp, vertical = 56.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Spacer(Modifier.height(36.dp))
                CallAvatar(call.peerAvatar, call.peerName, 128)
                Spacer(Modifier.height(22.dp))
                Text(call.peerName, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                Spacer(Modifier.height(8.dp))
                Text(
                    when {
                        call.phase == NativeCallPhase.CONNECTED -> formatCallDuration(connectedSeconds)
                        call.answered -> "Answered · connecting audio…"
                        call.phase == NativeCallPhase.OUTGOING -> "Ringing…"
                        call.phase == NativeCallPhase.CONNECTING -> "Connecting…"
                        else -> ""
                    },
                    color = FlopramPalette.textSecondary,
                    fontSize = 16.sp
                )
                Spacer(Modifier.weight(1f))
            }
        } else {
            Column(
                Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(top = 46.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                CallAvatar(call.peerAvatar, call.peerName, 46)
                Spacer(Modifier.height(6.dp))
                Text(call.peerName, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    formatCallDuration(connectedSeconds),
                    color = Color.White.copy(alpha = 0.72f),
                    fontSize = 14.sp
                )
            }
            LocalVideoSurface(
                Modifier.align(Alignment.TopEnd).padding(top = 52.dp, end = 16.dp)
                    .size(width = 104.dp, height = 150.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(16.dp))
            )
        }

        if (call.message != null && call.phase != NativeCallPhase.ENDED) {
            Text(
                call.message,
                color = FlopramPalette.textSecondary,
                fontSize = 12.sp,
                modifier = Modifier.align(Alignment.Center).padding(horizontal = 32.dp),
                textAlign = TextAlign.Center
            )
        }

        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 18.dp, vertical = 34.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(30.dp))
                    .background(Color(0xCC0B1427)).border(1.dp, Color(0x223A5273), RoundedCornerShape(30.dp))
                    .padding(vertical = 14.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                CallControl(
                    icon = if (call.muted) Icons.Filled.MicOff else Icons.Filled.Mic,
                    label = if (call.muted) "Unmute" else "Mute",
                    background = if (call.muted) Color(0xFF2B3B55) else Color(0xFF172338),
                    tint = Color.White
                ) { FlopramCallManager.toggleMute() }
                CallControl(
                    icon = if (call.speakerOn) Icons.Filled.VolumeUp else Icons.Filled.VolumeOff,
                    label = "Speaker",
                    background = if (call.speakerOn) FlopramPalette.primary else Color(0xFF172338),
                    tint = Color.White
                ) { FlopramCallManager.toggleSpeaker() }
                if (isVideo) {
                    CallControl(
                        icon = if (call.videoEnabled) Icons.Filled.Videocam else Icons.Filled.VideocamOff,
                        label = "Camera",
                        background = if (call.videoEnabled) Color(0xFF172338) else Color(0xFF2B3B55),
                        tint = Color.White
                    ) { FlopramCallManager.toggleVideo() }
                    CallControl(
                        icon = Icons.Filled.Cameraswitch,
                        label = "Flip",
                        background = Color(0xFF172338),
                        tint = Color.White
                    ) { FlopramCallManager.switchCamera() }
                }
                CallControl(
                    icon = Icons.Filled.CallEnd,
                    label = "End",
                    background = FlopramPalette.danger,
                    tint = Color.White
                ) { FlopramCallManager.end() }
            }
        }
    }
}

@Composable
private fun EndedCallScreen(call: NativeCallUiState, onClose: () -> Unit) {
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Box(
            Modifier.size(84.dp).clip(CircleShape).background(Color(0x3325C7D9)),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Filled.CallEnd, contentDescription = null, tint = FlopramPalette.accent, modifier = Modifier.size(38.dp))
        }
        Spacer(Modifier.height(20.dp))
        Text(
            if (call.phase == NativeCallPhase.FAILED) "Call failed" else "Call ended",
            color = Color.White,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(8.dp))
        Text(
            call.message ?: call.endedReason ?: "The call has ended.",
            color = FlopramPalette.textSecondary,
            fontSize = 14.sp,
            textAlign = TextAlign.Center
        )
        if (call.phase != NativeCallPhase.FAILED && call.peerName.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(call.peerName, color = FlopramPalette.textSecondary, fontSize = 13.sp)
        }
        Spacer(Modifier.height(26.dp))
        Box(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp))
                .background(Color.White).clickable(onClick = onClose)
                .padding(vertical = 15.dp),
            contentAlignment = Alignment.Center
        ) {
            Text("Close", color = Color(0xFF07101F), fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
    }
}

@Composable
private fun CallControl(
    icon: ImageVector,
    label: String,
    background: Color,
    tint: Color,
    onClick: () -> Unit
) {
    // 4.4.5 — the old Box + .clickable() circle had no ripple, no pressed
    // state and no disabled styling. FlopramRoundButton keeps the same
    // 54dp circle + label, with a real Material ripple and pressed state.
    // The red End button stays red (FlopramPalette.danger).
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        FlopramRoundButton(
            icon = icon,
            contentDescription = label,
            onClick = onClick,
            containerColor = background,
            contentColor = tint
        )
        Spacer(Modifier.height(6.dp))
        Text(label, color = FlopramPalette.textSecondary, fontSize = 11.sp)
    }
}

@Composable
private fun CallAvatar(avatar: String?, name: String, size: Int) {
    Box(
        Modifier.size(size.dp).clip(CircleShape)
            .background(Brush.linearGradient(listOf(FlopramPalette.primary, FlopramPalette.accent))),
        contentAlignment = Alignment.Center
    ) {
        if (!avatar.isNullOrBlank()) {
            AsyncImage(
                model = absoluteMediaUrl(avatar),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                name.take(1).uppercase().ifBlank { "F" },
                color = Color.White,
                fontSize = (size / 2.6f).sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
private fun LocalVideoSurface(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val eglContext = remember { FlopramCallManager.sharedEglBaseContext(context) }
    AndroidView(
        modifier = modifier,
        factory = { viewContext ->
            SurfaceViewRenderer(viewContext).apply {
                init(eglContext, null)
                setEnableHardwareScaler(true)
                setMirror(true)
                setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
                FlopramCallManager.attachLocalRenderer(this)
            }
        },
        onRelease = { renderer ->
            FlopramCallManager.detachLocalRenderer(renderer)
            runCatching { renderer.release() }
        }
    )
}

@Composable
private fun RemoteVideoSurface(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val eglContext = remember { FlopramCallManager.sharedEglBaseContext(context) }
    AndroidView(
        modifier = modifier,
        factory = { viewContext ->
            SurfaceViewRenderer(viewContext).apply {
                init(eglContext, null)
                setEnableHardwareScaler(true)
                setMirror(false)
                setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
                FlopramCallManager.attachRemoteRenderer(this)
            }
        },
        onRelease = { renderer ->
            FlopramCallManager.detachRemoteRenderer(renderer)
            runCatching { renderer.release() }
        }
    )
}

private fun formatCallDuration(seconds: Long): String {
    val hours = seconds / 3600
    val minutes = (seconds % 3600) / 60
    val remaining = seconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, remaining)
    } else {
        "%02d:%02d".format(minutes, remaining)
    }
}
