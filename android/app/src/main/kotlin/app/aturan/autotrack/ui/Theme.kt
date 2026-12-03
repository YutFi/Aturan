package app.aturan.autotrack.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Same palette as the Aturan web app (app/globals.css).
private val Dark = darkColorScheme(
    primary = Color(0xFF8B5CF6),
    onPrimary = Color.White,
    secondary = Color(0xFFB79CFF),
    background = Color(0xFF0B0914),
    onBackground = Color(0xFFF1EDFB),
    surface = Color(0xFF141122),
    onSurface = Color(0xFFF1EDFB),
    surfaceVariant = Color(0xFF1D1930),
    onSurfaceVariant = Color(0xFF9D95B8),
    error = Color(0xFFF87171),
)

private val Light = lightColorScheme(
    primary = Color(0xFF6D28D9),
    onPrimary = Color.White,
    secondary = Color(0xFF5B21B6),
    background = Color(0xFFF8F6FD),
    onBackground = Color(0xFF1B1530),
    surface = Color.White,
    onSurface = Color(0xFF1B1530),
    surfaceVariant = Color(0xFFF0ECFA),
    onSurfaceVariant = Color(0xFF625A7D),
    error = Color(0xFFDC2626),
)

val Good = Color(0xFF22C55E)
val Warn = Color(0xFFF59E0B)

@Composable
fun AturanTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
