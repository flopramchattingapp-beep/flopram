package com.flopram.nativeapp

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

private const val UPDATE_FEED = "https://flopram.vercel.app/mobile-updates/staging.json"
private const val TRUSTED_HOST = "flopram.vercel.app"
private const val MAX_APK_BYTES = 200L * 1024L * 1024L

private data class NativeUpdate(
    val version: String,
    val versionCode: Int,
    val apkUrl: String,
    val sha256: String,
    val notes: String
)

private val updateHttp by lazy {
    OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()
}

private suspend fun fetchNativeUpdate(): NativeUpdate? = withContext(Dispatchers.IO) {
    val request = Request.Builder().url(UPDATE_FEED).header("Cache-Control", "no-cache").get().build()
    updateHttp.newCall(request).execute().use { response ->
        if (!response.isSuccessful) error("Update check failed (HTTP ${response.code}).")
        val json = JSONObject(response.body?.string().orEmpty())
        val version = json.optString("version")
        val versionCode = json.optInt("versionCode", 0)
        val channel = json.optString("channel")
        val apkUrl = Uri.parse(json.optString("apkUrl"))
        val sha = json.optString("sha256").lowercase()
        require(channel == "staging") { "The update feed is not the Flopram staging channel." }
        require(version.matches(Regex("\\d+\\.\\d+\\.\\d+")) && versionCode > 0) { "The update version is invalid." }
        require(apkUrl.scheme == "https" && apkUrl.host == TRUSTED_HOST &&
            apkUrl.path == "/downloads/native/Flopram-native-Android-preview.apk") { "The update download address is not trusted." }
        require(sha.matches(Regex("[a-f0-9]{64}"))) { "The update checksum is invalid." }
        if (versionCode <= BuildConfig.VERSION_CODE) null
        else NativeUpdate(version, versionCode, apkUrl.toString(), sha, json.optString("notes"))
    }
}

private suspend fun downloadNativeUpdate(update: NativeUpdate, destination: File): File = withContext(Dispatchers.IO) {
    val request = Request.Builder().url(update.apkUrl).get().build()
    updateHttp.newCall(request).execute().use { response ->
        if (!response.isSuccessful) error("APK download failed (HTTP ${response.code}).")
        require(response.request.url.isHttps && response.request.url.host == TRUSTED_HOST) {
            "The APK download redirected to an untrusted address."
        }
        val body = response.body ?: error("The update server returned an empty file.")
        val expectedLength = body.contentLength()
        require(expectedLength == -1L || expectedLength in 1..MAX_APK_BYTES) { "The update package size is invalid." }
        destination.parentFile?.mkdirs()
        val digest = MessageDigest.getInstance("SHA-256")
        var total = 0L
        body.byteStream().use { input ->
            FileOutputStream(destination).use { output ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    require(total <= MAX_APK_BYTES) { "The update package is too large." }
                    digest.update(buffer, 0, count)
                    output.write(buffer, 0, count)
                }
                output.fd.sync()
            }
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        require(actual == update.sha256) { "The downloaded APK failed its SHA-256 check. It was not opened." }
        require(total > 0L) { "The downloaded APK is empty." }
        destination
    }
}

@Composable
internal fun NativeUpdateCard() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var checking by remember { mutableStateOf(false) }
    var installing by remember { mutableStateOf(false) }
    var update by remember { mutableStateOf<NativeUpdate?>(null) }
    var message by remember { mutableStateOf("Installed version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}).") }
    var error by remember { mutableStateOf(false) }

    fun check() {
        scope.launch {
            checking = true
            error = false
            try {
                update = fetchNativeUpdate()
                message = if (update == null) "Flopram is up to date on the staging channel."
                    else "Version ${update!!.version} is available."
            } catch (e: Exception) {
                error = true
                message = e.message ?: "Could not check for updates."
            } finally {
                checking = false
            }
        }
    }

    Column(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text("App updates", color = FlopramPalette.textPrimary, fontSize = 16.sp)
        Text(message, color = if (error) FlopramPalette.danger else FlopramPalette.textSecondary, fontSize = 12.sp)
        update?.let { available ->
            if (available.notes.isNotBlank()) {
                Text(available.notes, color = FlopramPalette.textSecondary, fontSize = 12.sp)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedButton(onClick = { check() }, enabled = !checking && !installing) {
                if (checking) CircularProgressIndicator()
                else Icon(Icons.Filled.Refresh, contentDescription = "Check for updates")
                Text("Check", modifier = Modifier.padding(start = 6.dp))
            }
            update?.let { available ->
                Button(onClick = {
                    scope.launch {
                        installing = true
                        error = false
                        try {
                            val file = File(context.cacheDir, "updates/Flopram-${available.version}.apk")
                            downloadNativeUpdate(available, file)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                                !context.packageManager.canRequestPackageInstalls()
                            ) {
                                message = "Allow Flopram to install updates, then tap Update again."
                                context.startActivity(
                                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
                                        .setData(Uri.parse("package:${context.packageName}"))
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            } else {
                                val contentUri = FileProvider.getUriForFile(
                                    context, "${context.packageName}.fileprovider", file
                                )
                                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                                    setDataAndType(contentUri, "application/vnd.android.package-archive")
                                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                context.startActivity(installIntent)
                                message = "Verified update downloaded. Android will ask you to confirm installation."
                            }
                        } catch (e: Exception) {
                            error = true
                            message = e.message ?: "Could not prepare the update."
                        } finally {
                            installing = false
                        }
                    }
                }, enabled = !installing) {
                    if (installing) CircularProgressIndicator()
                    else Icon(Icons.Filled.Download, contentDescription = "Download update")
                    Text(if (installing) "Preparing…" else "Update", modifier = Modifier.padding(start = 6.dp))
                }
            }
        }
    }
}
