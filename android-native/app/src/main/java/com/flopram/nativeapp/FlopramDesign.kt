package com.flopram.nativeapp

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Typography
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage

/**
 * Shared Flopram interaction primitives.
 *
 * The web client does not use stock Android dialogs; every overlay has a dark
 * elevated surface, a 20-28dp radius, a hairline border and a clear primary
 * action. These helpers keep new native surfaces consistent with that language
 * instead of scattering one-off Material defaults through the shell.
 */

internal val FlopramCardShape = RoundedCornerShape(18.dp)
internal val FlopramSheetShape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
internal val FlopramPillShape = RoundedCornerShape(999.dp)
/**
 * 4.4.5: the single design-system radius for text fields. The welcome/login
 * fields used 15dp, the chat input 24dp, the profile search 32dp and the
 * business search the Material default — four radii for the same element.
 * Every text field in the app now uses this shape.
 */
internal val FlopramFieldShape = RoundedCornerShape(18.dp)
/** Canonical primary-button geometry: 54dp tall, 18dp radius (FlopramDesign). */
internal val FlopramButtonHeight = 54.dp
internal val FlopramButtonShape = RoundedCornerShape(18.dp)

@Composable
internal fun FlopramSectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        color = FlopramPalette.textTertiary,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 1.6.sp,
        modifier = modifier
    )
}

@Composable
internal fun FlopramAvatar(
    url: String?,
    name: String,
    size: Dp,
    modifier: Modifier = Modifier,
    online: Boolean = false
) {
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .size(size)
                .clip(CircleShape)
                .background(FlopramPalette.elevatedSurface)
                .border(1.dp, FlopramPalette.divider, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Text(
                name.trim().take(1).uppercase().ifBlank { "?" },
                color = FlopramPalette.textPrimary,
                fontSize = (size.value * 0.4f).sp,
                fontWeight = FontWeight.Bold
            )
            if (!url.isNullOrBlank()) {
                AsyncImage(
                    model = absoluteMediaUrl(url),
                    contentDescription = "$name profile picture",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(size).clip(CircleShape)
                )
            }
        }
        if (online) {
            Box(
                Modifier
                    .align(Alignment.BottomEnd)
                    .size((size.value * 0.24f).dp.coerceAtLeast(10.dp))
                    .clip(CircleShape)
                    .background(FlopramPalette.success)
                    .border(2.dp, FlopramPalette.background, CircleShape)
            )
        }
    }
}

@Composable
internal fun FlopramIconTile(
    icon: ImageVector,
    tint: Color = FlopramPalette.primary,
    size: Dp = 42.dp
) {
    Box(
        Modifier
            .size(size)
            .clip(RoundedCornerShape(14.dp))
            .background(tint.copy(alpha = 0.14f))
            .border(1.dp, tint.copy(alpha = 0.18f), RoundedCornerShape(14.dp)),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(size * 0.48f))
    }
}

@Composable
internal fun FlopramActionRow(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
    supporting: String? = null,
    destructive: Boolean = false,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null
) {
    val tint = if (destructive) FlopramPalette.danger else FlopramPalette.textPrimary
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        FlopramIconTile(
            icon = icon,
            tint = if (destructive) FlopramPalette.danger else FlopramPalette.textSecondary,
            size = 36.dp
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(label, color = tint, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1)
            if (!supporting.isNullOrBlank()) {
                Text(
                    supporting,
                    color = FlopramPalette.textTertiary,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        trailing?.invoke()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FlopramSheet(
    onDismissRequest: () -> Unit,
    title: String? = null,
    subtitle: String? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = sheetState,
        containerColor = FlopramPalette.elevatedSurface,
        contentColor = FlopramPalette.textPrimary,
        scrimColor = Color.Black.copy(alpha = 0.72f),
        shape = FlopramSheetShape,
        dragHandle = {
            Box(
                Modifier
                    .padding(top = 10.dp, bottom = 6.dp)
                    .width(44.dp)
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.18f))
            )
        }
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            if (!title.isNullOrBlank()) {
                Text(
                    title,
                    color = FlopramPalette.textPrimary,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(start = 4.dp, bottom = if (subtitle.isNullOrBlank()) 10.dp else 2.dp)
                )
            }
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    color = FlopramPalette.textSecondary,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(start = 4.dp, bottom = 10.dp)
                )
            }
            content()
        }
    }
}

@Composable
internal fun FlopramDialog(
    title: String,
    onDismissRequest: () -> Unit,
    confirmLabel: String,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
    message: String? = null,
    dismissLabel: String? = "Cancel",
    destructive: Boolean = false,
    confirmEnabled: Boolean = true,
    content: (@Composable ColumnScope.() -> Unit)? = null
) {
    Dialog(
        onDismissRequest = onDismissRequest,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Surface(
            modifier = modifier.fillMaxWidth(0.9f),
            shape = RoundedCornerShape(22.dp),
            color = FlopramPalette.elevatedSurface,
            border = borderStroke(),
            tonalElevation = 0.dp
        ) {
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        title,
                        color = FlopramPalette.textPrimary,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.06f))
                            .clickable(onClick = onDismissRequest),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            Icons.Filled.Close,
                            contentDescription = "Close",
                            tint = FlopramPalette.textSecondary,
                            modifier = Modifier.size(17.dp)
                        )
                    }
                }
                if (!message.isNullOrBlank()) {
                    Text(message, color = FlopramPalette.textSecondary, fontSize = 14.sp, lineHeight = 20.sp)
                }
                content?.invoke(this)
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (!dismissLabel.isNullOrBlank()) {
                        TextButton(onClick = onDismissRequest) {
                            Text(dismissLabel, color = FlopramPalette.textSecondary)
                        }
                    }
                    Button(
                        onClick = onConfirm,
                        enabled = confirmEnabled,
                        shape = FlopramPillShape,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (destructive) FlopramPalette.danger else FlopramPalette.primary,
                            contentColor = Color.White,
                            disabledContainerColor = FlopramPalette.primary.copy(alpha = 0.35f)
                        ),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 10.dp)
                    ) {
                        Text(confirmLabel, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
internal fun FlopramEmptyState(
    icon: ImageVector,
    title: String,
    body: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(
            Modifier
                .size(54.dp)
                .clip(CircleShape)
                .background(FlopramPalette.surface)
                .border(1.dp, FlopramPalette.divider, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = null, tint = FlopramPalette.textTertiary, modifier = Modifier.size(25.dp))
        }
        Text(title, color = FlopramPalette.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        Text(body, color = FlopramPalette.textSecondary, fontSize = 13.sp, lineHeight = 19.sp, textAlign = TextAlign.Center)
        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction) {
                Text(actionLabel, color = FlopramPalette.primary, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

internal fun borderStroke() = androidx.compose.foundation.BorderStroke(1.dp, FlopramPalette.divider)

private val FlopramFontFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
    Font(R.font.plus_jakarta_sans_extrabold, FontWeight.ExtraBold)
)

/** Material typography mapped to the web `fontSize` scale in tailwind.config.ts. */
internal val FlopramTypography = Typography(
    displayLarge = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 36.sp, lineHeight = 42.sp, letterSpacing = (-0.6).sp),
    displayMedium = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 32.sp, lineHeight = 37.sp, letterSpacing = (-0.64).sp),
    displaySmall = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 32.sp, letterSpacing = (-0.56).sp),
    headlineLarge = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 31.sp, letterSpacing = (-0.4).sp),
    headlineMedium = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 29.sp, letterSpacing = (-0.24).sp),
    headlineSmall = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 24.sp, letterSpacing = (-0.2).sp),
    titleLarge = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 25.sp, letterSpacing = (-0.2).sp),
    titleMedium = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 23.sp),
    titleSmall = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 21.sp),
    bodyLarge = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 19.sp),
    labelLarge = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 20.sp),
    labelMedium = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 17.sp),
    labelSmall = TextStyle(fontFamily = FlopramFontFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, lineHeight = 15.sp)
)

@Composable
internal fun FlopramStatusPill(text: String, color: Color = FlopramPalette.success) {
    Row(
        Modifier
            .clip(FlopramPillShape)
            .background(color.copy(alpha = 0.14f))
            .border(1.dp, color.copy(alpha = 0.24f), FlopramPillShape)
            .padding(horizontal = 9.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(Icons.Filled.Check, contentDescription = null, tint = color, modifier = Modifier.size(11.dp))
        Text(text, color = color, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
    }
}

/**
 * 4.4.5 — the one primary-button component. Before this, every screen built
 * its own raw Material3 Button (54dp/18dp on welcome, 52dp/16dp on the auth
 * submit, pill in dialogs and the business sheet, no disabled-state rule
 * anywhere except the dialog confirm). All primary actions now go through
 * here: 54dp tall, 18dp radius, Flopram blue, elevation that lifts on press,
 * and explicit disabled colours. Icon + label are aligned in one Row.
 */
@Composable
internal fun FlopramPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    destructive: Boolean = false
) {
    val container = if (destructive) FlopramPalette.danger else FlopramPalette.primary
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        modifier = modifier.height(FlopramButtonHeight),
        shape = FlopramButtonShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = Color.White,
            disabledContainerColor = container.copy(alpha = 0.35f),
            disabledContentColor = Color.White.copy(alpha = 0.6f)
        ),
        elevation = ButtonDefaults.buttonElevation(
            defaultElevation = 2.dp,
            pressedElevation = 6.dp,
            disabledElevation = 0.dp
        )
    ) {
        if (loading) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = Color.White)
        } else {
            if (icon != null) {
                Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, fontWeight = FontWeight.Bold)
        }
    }
}

/** 4.4.5 — secondary action: same 54dp × 18dp geometry as the primary button. */
@Composable
internal fun FlopramSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(FlopramButtonHeight),
        shape = FlopramButtonShape,
        colors = ButtonDefaults.outlinedButtonColors(
            contentColor = FlopramPalette.textPrimary,
            disabledContentColor = FlopramPalette.textPrimary.copy(alpha = 0.45f)
        ),
        border = BorderStroke(1.dp, FlopramPalette.primary.copy(alpha = 0.55f))
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text)
    }
}

/**
 * 4.4.5 — round action button (mic / send / stop in chat input, mute /
 * speaker / camera / flip / end in calls). Replaces the old
 * `IconButton + .background()` circles, which had no ripple, no pressed
 * state and no disabled styling. A real Material3 IconButton with a
 * container colour keeps the ripple and the disabled state; 54dp everywhere.
 */
@Composable
internal fun FlopramRoundButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = FlopramPalette.primary,
    contentColor: Color = Color.White,
    enabled: Boolean = true,
    loading: Boolean = false,
    size: Dp = 54.dp
) {
    IconButton(
        onClick = onClick,
        enabled = enabled && !loading,
        modifier = modifier.size(size),
        colors = IconButtonDefaults.iconButtonColors(
            containerColor = containerColor,
            contentColor = contentColor,
            disabledContainerColor = containerColor.copy(alpha = 0.35f),
            disabledContentColor = Color.White.copy(alpha = 0.6f)
        )
    ) {
        if (loading) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = Color.White)
        } else {
            Icon(icon, contentDescription = contentDescription, modifier = Modifier.size(25.dp))
        }
    }
}
