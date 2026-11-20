package com.flopram.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFF6C5CE7),
    onPrimary = Color(0xFFFFFFFF),
    background = Color(0xFF0B0B12),
    onBackground = Color(0xFFF5F5FA),
    surface = Color(0xFF14141F),
    onSurface = Color(0xFFF5F5FA),
    surfaceVariant = Color(0xFF1E1E30),
    onSurfaceVariant = Color(0xFFB9B9CC),
    outline = Color(0xFF2A2A42),
)

private val LightColorScheme = lightColorScheme(
    primary = Color(0xFF6C5CE7),
    onPrimary = Color(0xFFFFFFFF),
    background = Color(0xFFF7F7FA),
    onBackground = Color(0xFF14141F),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF14141F),
    surfaceVariant = Color(0xEEEFF4),
    onSurfaceVariant = Color(0xFF5A5A70),
    outline = Color(0xFFD9D9E6),
)

data class FlopramLocalColors(
    val background: Color = DarkColorScheme.background,
    val surface: Color = DarkColorScheme.surface,
)

val LocalFlopramColors = staticCompositionLocalOf { FlopramLocalColors() }

@Composable
fun FlopramTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit,
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    MaterialTheme(
        colorScheme = colorScheme,
        content = content,
    )
}
