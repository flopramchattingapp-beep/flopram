package com.flopram.nativeapp

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.FastForward
import androidx.compose.material.icons.filled.Fullscreen
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.platform.LocalContext
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView

/** In-app Media3 video playback with seek, speed, save and fullscreen controls. */
@OptIn(UnstableApi::class)
@Composable
internal fun NativeMediaVideoPlayer(
    url: String,
    fileName: String,
    onSave: (String, String) -> Unit
) {
    val context = LocalContext.current
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(url))
            prepare()
        }
    }
    var speed by remember(url) { mutableFloatStateOf(1f) }
    var fullscreen by remember(url) { mutableStateOf(false) }
    val speeds = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f)

    DisposableEffect(player) {
        onDispose { player.release() }
    }

    fun skip(seconds: Long) {
        val duration = player.duration.takeIf { it > 0 } ?: Long.MAX_VALUE
        player.seekTo((player.currentPosition + seconds * 1000).coerceIn(0L, duration))
    }

    @Composable
    fun Controls() {
        Row(
            modifier = Modifier.fillMaxWidth().background(Color(0xFF080B12)).padding(horizontal = 4.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            IconButton(onClick = { skip(-10) }) {
                Icon(Icons.Filled.Replay10, contentDescription = "Back 10 seconds", tint = Color.White)
            }
            IconButton(onClick = { skip(10) }) {
                Icon(Icons.Filled.FastForward, contentDescription = "Forward 10 seconds", tint = Color.White)
            }
            TextButton(onClick = {
                val next = (speeds.indexOf(speed).takeIf { it >= 0 } ?: 2).let { (it + 1) % speeds.size }
                speed = speeds[next]
                player.setPlaybackSpeed(speed)
            }) {
                Text("${speed}×", color = Color.White)
            }
            IconButton(onClick = { onSave(url, fileName) }) {
                Icon(Icons.Filled.Download, contentDescription = "Save video to device", tint = Color.White)
            }
            IconButton(onClick = { fullscreen = true }) {
                Icon(Icons.Filled.Fullscreen, contentDescription = "Full screen video", tint = Color.White)
            }
        }
    }

    Column(
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.Black)
    ) {
        AndroidView(
            factory = { viewContext ->
                PlayerView(viewContext).apply {
                    useController = true
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                    this.player = player
                }
            },
            update = { it.player = player },
            modifier = Modifier.fillMaxWidth().height(220.dp)
        )
        Controls()
    }

    if (fullscreen) {
        Dialog(
            onDismissRequest = { fullscreen = false },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(modifier = Modifier.fillMaxSize(), color = Color.Black) {
                Column(modifier = Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center) {
                    AndroidView(
                        factory = { viewContext ->
                            PlayerView(viewContext).apply {
                                useController = true
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                                this.player = player
                            }
                        },
                        update = { it.player = player },
                        modifier = Modifier.fillMaxWidth().weight(1f)
                    )
                    Controls()
                    TextButton(onClick = { fullscreen = false }, modifier = Modifier.fillMaxWidth()) {
                        Text("Close full screen", color = Color.White)
                    }
                }
            }
        }
    }
}
