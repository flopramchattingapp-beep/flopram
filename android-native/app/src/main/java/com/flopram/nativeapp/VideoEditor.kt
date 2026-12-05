package com.flopram.nativeapp

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import androidx.media3.common.MediaItem
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Real video editing before upload. The selected range is re-encoded with
 * Media3 Transformer, so the server receives exactly the clip the sender
 * previewed instead of the full original file.
 */
@Composable
internal fun VideoEditorDialog(
    sourceUri: Uri,
    onCancel: () -> Unit,
    onDone: (Uri) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var durationMs by remember(sourceUri) { mutableStateOf(0L) }
    var startMs by remember(sourceUri) { mutableStateOf(0f) }
    var endMs by remember(sourceUri) { mutableStateOf(0f) }
    var saving by remember(sourceUri) { mutableStateOf(false) }
    var error by remember(sourceUri) { mutableStateOf<String?>(null) }
    val thumbnail by produceState<Bitmap?>(initialValue = null, sourceUri) {
        value = withContext(Dispatchers.IO) {
            runCatching {
                val retriever = MediaMetadataRetriever()
                try {
                    retriever.setDataSource(context, sourceUri)
                    val duration = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                        ?.toLongOrNull() ?: 0L
                    durationMs = duration
                    startMs = 0f
                    endMs = duration.coerceAtLeast(1L).toFloat()
                    retriever.getFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                } finally {
                    runCatching { retriever.release() }
                }
            }.getOrNull()
        }
    }
    val minSelectionMs = 500f
    val selectedMs = (endMs - startMs).coerceAtLeast(0f)

    Dialog(
        onDismissRequest = { if (!saving) onCancel() },
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Column(Modifier.fillMaxSize().background(Color(0xFF02050B))) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = { if (!saving) onCancel() }) {
                    Icon(Icons.Filled.Close, contentDescription = "Cancel video editing", tint = FlopramPalette.textPrimary)
                }
                Text(
                    "Trim video",
                    color = FlopramPalette.textPrimary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                Box(
                    Modifier.size(44.dp).clip(CircleShape).background(FlopramPalette.primary)
                        .clickable(enabled = !saving && durationMs > 0) {
                            saving = true
                            error = null
                            scope.launch {
                                try {
                                    val output = withContext(Dispatchers.Main) {
                                        exportTrimmedVideo(
                                            context = context,
                                            sourceUri = sourceUri,
                                            startMs = startMs.toLong().coerceAtLeast(0L),
                                            endMs = endMs.toLong().coerceAtMost(durationMs)
                                        )
                                    }
                                    onDone(FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", output))
                                } catch (e: Exception) {
                                    error = e.message ?: "The trimmed video could not be prepared."
                                } finally {
                                    saving = false
                                }
                            }
                        },
                    contentAlignment = Alignment.Center
                ) {
                    if (saving) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                    else Icon(Icons.Filled.ContentCut, contentDescription = "Save trimmed video", tint = Color.White, modifier = Modifier.size(20.dp))
                }
            }
            Box(
                Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center
            ) {
                when {
                    thumbnail != null -> Image(
                        bitmap = thumbnail!!.asImageBitmap(),
                        contentDescription = "Video preview frame",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)
                    )
                    durationMs == 0L -> CircularProgressIndicator(color = FlopramPalette.accent)
                    else -> Text("This video could not be opened.", color = FlopramPalette.textSecondary)
                }
            }
            error?.let {
                Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = FlopramPalette.textSecondary, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        "${formatVideoTime(startMs.toLong())} – ${formatVideoTime(endMs.toLong())}  ·  ${formatVideoTime(selectedMs.toLong())} selected",
                        color = FlopramPalette.textPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
                if (durationMs > 0) {
                    Text("Start", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                    Slider(
                        value = startMs,
                        onValueChange = { value ->
                            startMs = value.coerceIn(0f, (endMs - minSelectionMs).coerceAtLeast(0f))
                        },
                        valueRange = 0f..durationMs.toFloat()
                    )
                    Text("End", color = FlopramPalette.textSecondary, fontSize = 11.sp)
                    Slider(
                        value = endMs,
                        onValueChange = { value ->
                            endMs = value.coerceIn(startMs + minSelectionMs, durationMs.toFloat())
                        },
                        valueRange = 0f..durationMs.toFloat()
                    )
                }
                Text(
                    "The clip is re-encoded on this device and only the selected range is uploaded.",
                    color = FlopramPalette.textSecondary,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(bottom = 12.dp)
                )
            }
        }
    }
}

private fun formatVideoTime(ms: Long): String {
    val totalSeconds = (ms / 1000L).coerceAtLeast(0L)
    val minutes = totalSeconds / 60
    val seconds = totalSeconds % 60
    return "$minutes:${seconds.toString().padStart(2, '0')}"
}

/** Runs Transformer and suspends until the export finishes or fails. */
private suspend fun exportTrimmedVideo(
    context: Context,
    sourceUri: Uri,
    startMs: Long,
    endMs: Long
): File = suspendCancellableCoroutine { continuation ->
    val directory = File(context.cacheDir, "media").apply { mkdirs() }
    val output = File.createTempFile("flopram-trimmed-", ".mp4", directory)
    val mediaItem = MediaItem.Builder()
        .setUri(sourceUri)
        .setClippingConfiguration(
            MediaItem.ClippingConfiguration.Builder()
                .setStartPositionMs(startMs)
                .setEndPositionMs(endMs)
                .build()
        )
        .build()
    val edited = EditedMediaItem.Builder(mediaItem).build()
    val transformer = Transformer.Builder(context)
        .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                if (continuation.isActive) continuation.resume(output)
            }

            override fun onError(
                composition: Composition,
                exportResult: ExportResult,
                exportException: ExportException
            ) {
                if (continuation.isActive) {
                    continuation.resumeWithException(
                        IllegalStateException(
                            exportException.message?.takeIf { it.isNotBlank() }
                                ?: "The video could not be trimmed on this device."
                        )
                    )
                }
            }
        })
        .build()
    continuation.invokeOnCancellation { runCatching { transformer.cancel() } }
    try {
        transformer.start(edited, output.absolutePath)
    } catch (e: Exception) {
        if (continuation.isActive) {
            continuation.resumeWithException(
                IllegalStateException(e.message ?: "The video could not be trimmed on this device.")
            )
        }
    }
}
