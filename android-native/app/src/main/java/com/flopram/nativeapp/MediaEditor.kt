package com.flopram.nativeapp

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Crop
import androidx.compose.material.icons.filled.Flip
import androidx.compose.material.icons.filled.RotateRight
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.exifinterface.media.ExifInterface
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

private data class CropAspect(val label: String, val ratio: Float?)

private val cropAspects = listOf(
    CropAspect("Original", null),
    CropAspect("1:1", 1f),
    CropAspect("4:5", 4f / 5f),
    CropAspect("16:9", 16f / 9f)
)

/**
 * Real photo editing before upload: decode, honour EXIF orientation, rotate,
 * flip and crop to a chosen aspect. The edited JPEG replaces the original
 * selection when the composer uploads it, so the server stores exactly what
 * the sender previewed.
 */
@Composable
internal fun ImageEditorDialog(
    sourceUri: Uri,
    onCancel: () -> Unit,
    onDone: (Uri) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var rotation by remember(sourceUri) { mutableIntStateOf(0) }
    var flipped by remember(sourceUri) { mutableStateOf(false) }
    var aspect by remember(sourceUri) { mutableStateOf(cropAspects.first()) }
    var saving by remember(sourceUri) { mutableStateOf(false) }
    var error by remember(sourceUri) { mutableStateOf<String?>(null) }
    val source by produceState<Bitmap?>(initialValue = null, sourceUri) {
        value = withContext(Dispatchers.IO) { runCatching { decodeEditableBitmap(context, sourceUri) }.getOrNull() }
    }
    val preview by produceState<Bitmap?>(initialValue = null, source, rotation, flipped, aspect) {
        val bitmap = source ?: return@produceState
        value = withContext(Dispatchers.IO) {
            runCatching { transformBitmap(bitmap, rotation, flipped, aspect.ratio) }.getOrNull()
        }
    }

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
                    Icon(Icons.Filled.Close, contentDescription = "Cancel editing", tint = FlopramPalette.textPrimary)
                }
                Text(
                    "Edit photo",
                    color = FlopramPalette.textPrimary,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                Box(
                    Modifier.size(44.dp).clip(CircleShape).background(FlopramPalette.primary)
                        .clickable(enabled = !saving && source != null) {
                            val bitmap = source ?: return@clickable
                            saving = true
                            error = null
                            scope.launch {
                                try {
                                    val edited = withContext(Dispatchers.IO) {
                                        writeEditedBitmap(context, transformBitmap(bitmap, rotation, flipped, aspect.ratio))
                                    }
                                    onDone(FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", edited))
                                } catch (e: Exception) {
                                    error = e.message ?: "The edited photo could not be prepared."
                                } finally {
                                    saving = false
                                }
                            }
                        },
                    contentAlignment = Alignment.Center
                ) {
                    if (saving) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                    else Icon(Icons.Filled.Send, contentDescription = "Send edited photo", tint = Color.White, modifier = Modifier.size(20.dp))
                }
            }
            Box(
                Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center
            ) {
                when {
                    preview != null -> Image(
                        bitmap = preview!!.asImageBitmap(),
                        contentDescription = "Edited photo preview",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize().padding(vertical = 8.dp)
                    )
                    source == null -> CircularProgressIndicator(color = FlopramPalette.accent)
                    else -> Text("This image could not be opened.", color = FlopramPalette.textSecondary)
                }
            }
            error?.let {
                Text(it, color = FlopramPalette.danger, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                EditorTool("Rotate", Icons.Filled.RotateRight, Modifier.weight(1f)) {
                    rotation = (rotation + 90) % 360
                }
                EditorTool("Flip", Icons.Filled.Flip, Modifier.weight(1f)) {
                    flipped = !flipped
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                cropAspects.forEach { option ->
                    val selected = option == aspect
                    Row(
                        Modifier.weight(1f).clip(RoundedCornerShape(999.dp))
                            .background(if (selected) FlopramPalette.primary else FlopramPalette.elevatedSurface)
                            .border(1.dp, if (selected) Color.Transparent else FlopramPalette.divider, RoundedCornerShape(999.dp))
                            .clickable { aspect = option }
                            .padding(vertical = 9.dp, horizontal = 4.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Filled.Crop,
                            contentDescription = null,
                            tint = if (selected) Color.White else FlopramPalette.textSecondary,
                            modifier = Modifier.size(13.dp)
                        )
                        Spacer(Modifier.size(4.dp))
                        Text(
                            option.label,
                            color = if (selected) Color.White else FlopramPalette.textSecondary,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EditorTool(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier,
    onClick: () -> Unit
) {
    Row(
        modifier.clip(RoundedCornerShape(16.dp))
            .background(FlopramPalette.elevatedSurface)
            .border(1.dp, FlopramPalette.divider, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(icon, contentDescription = null, tint = FlopramPalette.textPrimary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.size(7.dp))
        Text(label, color = FlopramPalette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

private fun decodeEditableBitmap(context: Context, uri: Uri): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IllegalStateException("This image could not be opened.")
    }
    var sample = 1
    while (bounds.outWidth / sample > 2048 || bounds.outHeight / sample > 2048) sample *= 2
    val options = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    val decoded = context.contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, options)
    } ?: throw IllegalStateException("This image could not be opened.")
    val orientation = runCatching {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            ExifInterface(stream).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
        } ?: ExifInterface.ORIENTATION_NORMAL
    }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
    return applyExifOrientation(decoded, orientation)
}

private fun applyExifOrientation(bitmap: Bitmap, orientation: Int): Bitmap {
    val matrix = android.graphics.Matrix()
    when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
        else -> return bitmap
    }
    return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true).also {
        if (it !== bitmap) bitmap.recycle()
    }
}

private fun transformBitmap(source: Bitmap, rotation: Int, flipped: Boolean, aspectRatio: Float?): Bitmap {
    val width = source.width
    val height = source.height
    val quarterTurn = rotation % 180 != 0
    val rotatedWidth = if (quarterTurn) height else width
    val rotatedHeight = if (quarterTurn) width else height
    val rotated = Bitmap.createBitmap(rotatedWidth, rotatedHeight, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(rotated)
    canvas.save()
    canvas.translate(rotatedWidth / 2f, rotatedHeight / 2f)
    canvas.rotate(rotation.toFloat())
    if (flipped) canvas.scale(-1f, 1f)
    canvas.translate(-width / 2f, -height / 2f)
    canvas.drawBitmap(source, 0f, 0f, Paint(Paint.FILTER_BITMAP_FLAG))
    canvas.restore()
    if (aspectRatio == null) return rotated
    val currentRatio = rotatedWidth.toFloat() / rotatedHeight.toFloat()
    var cropWidth = rotatedWidth
    var cropHeight = rotatedHeight
    if (currentRatio > aspectRatio) {
        cropWidth = (rotatedHeight * aspectRatio).toInt().coerceAtLeast(1)
    } else if (currentRatio < aspectRatio) {
        cropHeight = (rotatedWidth / aspectRatio).toInt().coerceAtLeast(1)
    }
    val x = ((rotatedWidth - cropWidth) / 2).coerceAtLeast(0)
    val y = ((rotatedHeight - cropHeight) / 2).coerceAtLeast(0)
    return Bitmap.createBitmap(rotated, x, y, cropWidth, cropHeight).also {
        if (it !== rotated) rotated.recycle()
    }
}

private fun writeEditedBitmap(context: Context, bitmap: Bitmap): File {
    val directory = File(context.cacheDir, "media").apply { mkdirs() }
    val output = File.createTempFile("flopram-edited-", ".jpg", directory)
    FileOutputStream(output).use { stream ->
        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 90, stream)) {
            throw IllegalStateException("The edited photo could not be saved.")
        }
    }
    return output
}
