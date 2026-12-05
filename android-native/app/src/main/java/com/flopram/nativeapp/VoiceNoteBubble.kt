package com.flopram.nativeapp

import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import kotlinx.coroutines.delay
import org.json.JSONArray
import kotlin.math.roundToInt

/**
 * Ensures only one voice note plays at a time across the conversation list.
 * ExoPlayer instances are owned by their bubble; this object only coordinates.
 */
private object VoicePlaybackCoordinator {
    private var active: ExoPlayer? = null

    fun claim(player: ExoPlayer) {
        if (active !== player) active?.pause()
        active = player
    }

    fun release(player: ExoPlayer) {
        if (active === player) active = null
    }
}

private fun formatVoiceTime(milliseconds: Long): String {
    val totalSeconds = (milliseconds / 1000L).coerceAtLeast(0L)
    val minutes = totalSeconds / 60
    val seconds = totalSeconds % 60
    return "%d:%02d".format(minutes, seconds)
}

/**
 * Matches `client/components/VoiceMessageBubble.tsx`: a circular play/pause
 * control, a seekable waveform, a duration label and an explicit error state.
 * The web stores an optional base64-encoded JSON waveform; invalid/legacy
 * values fall back to the same deterministic visual used on web.
 */
@Composable
internal fun VoiceNoteBubble(
    url: String,
    durationSeconds: Int?,
    waveform: String?,
    primaryText: Color = Color.White,
    secondaryText: Color = Color.White.copy(alpha = 0.62f),
    accent: Color = Color.White
) {
    val context = LocalContext.current
    var player by remember(url) { mutableStateOf<ExoPlayer?>(null) }
    var isPlaying by remember(url) { mutableStateOf(false) }
    var positionMs by remember(url) { mutableLongStateOf(0L) }
    var durationMs by remember(url) { mutableLongStateOf(((durationSeconds ?: 0).coerceAtLeast(0)) * 1000L) }
    var playbackError by remember(url) { mutableStateOf(false) }
    var trackWidth by remember(url) { mutableIntStateOf(0) }
    val bars = remember(waveform) { voiceWaveformBars(waveform) }

    fun ensurePlayer(): ExoPlayer {
        player?.let { return it }
        val created = ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
        }
        player = created
        return created
    }

    DisposableEffect(player) {
        val current = player
        if (current == null) {
            onDispose { }
        } else {
            val listener = object : Player.Listener {
                override fun onIsPlayingChanged(playing: Boolean) {
                    isPlaying = playing
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    when (playbackState) {
                        Player.STATE_READY -> {
                            if (current.duration > 0) durationMs = current.duration
                            playbackError = false
                        }
                        Player.STATE_ENDED -> {
                            isPlaying = false
                            positionMs = 0L
                            current.seekTo(0)
                        }
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    isPlaying = false
                    playbackError = true
                }
            }
            current.addListener(listener)
            onDispose {
                current.removeListener(listener)
                VoicePlaybackCoordinator.release(current)
                current.release()
            }
        }
    }

    LaunchedEffect(isPlaying, player) {
        while (isPlaying) {
            positionMs = player?.currentPosition?.coerceAtLeast(0L) ?: 0L
            delay(120)
        }
    }

    val totalMs = durationMs.coerceAtLeast(1L)
    val progress = (positionMs.toFloat() / totalMs.toFloat()).coerceIn(0f, 1f)

    Column(Modifier.width(240.dp).padding(horizontal = 2.dp, vertical = 2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier
                    .size(40.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.18f))
                    .clickable {
                        playbackError = false
                        val activePlayer = ensurePlayer()
                        VoicePlaybackCoordinator.claim(activePlayer)
                        when {
                            activePlayer.isPlaying -> activePlayer.pause()
                            activePlayer.playbackState == Player.STATE_ENDED -> {
                                activePlayer.seekTo(0)
                                activePlayer.play()
                            }
                            else -> activePlayer.play()
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    if (isPlaying) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                    contentDescription = if (isPlaying) "Pause voice message" else "Play voice message",
                    tint = primaryText,
                    modifier = Modifier.size(21.dp)
                )
            }
            Spacer(Modifier.width(10.dp))
            Row(
                Modifier
                    .weight(1f)
                    .height(32.dp)
                    .onSizeChanged { trackWidth = it.width }
                    .pointerInput(trackWidth, durationMs) {
                        detectTapGestures { offset ->
                            if (trackWidth <= 0) return@detectTapGestures
                            val activePlayer = ensurePlayer()
                            val fraction = (offset.x / trackWidth.toFloat()).coerceIn(0f, 1f)
                            activePlayer.seekTo((totalMs * fraction).toLong())
                            positionMs = (totalMs * fraction).toLong()
                        }
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                bars.forEachIndexed { index, heightFraction ->
                    val played = (index + 1f) / bars.size <= progress
                    Box(
                        Modifier
                            .weight(1f)
                            .height((32f * heightFraction).dp.coerceAtLeast(4.dp))
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (played) accent else Color.White.copy(alpha = 0.42f))
                    )
                }
            }
            Spacer(Modifier.width(10.dp))
            Text(
                formatVoiceTime(if (isPlaying || positionMs > 0L) positionMs else durationMs),
                color = secondaryText,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium
            )
        }
        if (playbackError) {
            Text(
                "Audio could not be played. Tap play to retry.",
                color = Color(0xFFFCA5A5),
                fontSize = 10.sp,
                modifier = Modifier.padding(top = 4.dp)
            )
        }
    }
}

private fun voiceWaveformBars(raw: String?): List<Float> {
    if (!raw.isNullOrBlank()) {
        val decoded = runCatching {
            val bytes = Base64.decode(raw, Base64.DEFAULT)
            JSONArray(String(bytes, Charsets.UTF_8))
        }.getOrNull()
        if (decoded != null && decoded.length() > 0) {
            return List(minOf(decoded.length(), 48)) { index ->
                decoded.optDouble(index, 0.3).toFloat().coerceIn(0.08f, 1f)
            }
        }
    }
    return List(34) { index ->
        val shape = kotlin.math.abs(kotlin.math.sin(index * 0.67) * kotlin.math.cos(index * 0.19))
        (0.18f + shape.toFloat() * 0.72f).coerceIn(0.12f, 0.95f)
    }
}
