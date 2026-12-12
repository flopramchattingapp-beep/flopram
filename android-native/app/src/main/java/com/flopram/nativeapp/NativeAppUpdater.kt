package com.flopram.nativeapp

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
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
import androidx.compose.material3.LinearProgressIndicator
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
        .followRedirects(true)
        .followSslRedirects(true)
        .build()
}

private suspend fun fetchNativeUpdate(): NativeUpdate? = withContext(Dispatchers.IO) {
    val request = Request.Builder().url(UPDATE_FEED).header("Cache-Control", "no-cache").get().build()
    updateHttp.newCall(request).execute().use { response ->
        if (!response.isSuccessful) error("Update check failed (HTTP ${response.code}).")
        require(response.request.url.isHttps && response.request.url.host == TRUSTED_HOST &&
            response.request.url.encodedPath == "/mobile-updates/staging.json") {
            "The update feed redirected to an untrusted address."
        }
        val json = JSONObject(response.body?.string().orEmpty())
        val version = json.optString("version")
        val versionCode = json.optInt("versionCode", 0)
        val channel = json.optString("channel")
        val apkUrl = Uri.parse(json.optString("apkUrl"))
        val sha = json.optString("sha256").lowercase()
        require(channel == "staging") { "The update feed is not the Flopram staging channel." }
        require(version.matches(Regex("\\d+\\.\\d+\\.\\d+(?:-[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*)?")) && versionCode > 0) { "The update version is invalid." }
        require(apkUrl.scheme == "https" && apkUrl.host == TRUSTED_HOST &&
            apkUrl.path == "/downloads/native/Flopram-native-Android-preview.apk") { "The update download address is not trusted." }
        require(sha.matches(Regex("[a-f0-9]{64}"))) { "The update checksum is invalid." }
        if (versionCode <= BuildConfig.VERSION_CODE) null
        else NativeUpdate(version, versionCode, apkUrl.toString(), sha, json.optString("notes"))
    }
}

private suspend fun downloadNativeUpdate(
    update: NativeUpdate,
    destination: File,
    onProgress: (downloadedBytes: Long, totalBytes: Long) -> Unit
): File = withContext(Dispatchers.IO) {
    val request = Request.Builder().url(update.apkUrl).get().build()
    updateHttp.newCall(request).execute().use { response ->
        if (!response.isSuccessful) error("APK download failed (HTTP ${response.code}).")
        require(response.request.url.isHttps && response.request.url.host == TRUSTED_HOST) {
            "The APK download redirected to an untrusted address."
        }
        val body = response.body ?: error("The update server returned an empty file.")
        require(response.request.url.isHttps && response.request.url.host == TRUSTED_HOST &&
            response.request.url.encodedPath == "/downloads/native/Flopram-native-Android-preview.apk") {
            "The APK download redirected to an untrusted address."
        }
        val contentType = body.contentType()?.toString()?.lowercase().orEmpty()
        require(!contentType.contains("text/html")) {
            "The update server returned a web page instead of an APK."
        }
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
                    withContext(Dispatchers.Main) { onProgress(total, expectedLength) }
                }
                output.fd.sync()
            }
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        require(actual == update.sha256) { "The downloaded APK failed its SHA-256 check. It was not opened." }
        require(total > 0L) { "The downloaded APK is empty." }
        withContext(Dispatchers.Main) { onProgress(total, total) }
        destination
    }
}


@Suppress("DEPRECATION")
private fun packageVersionCode(info: PackageInfo): Long {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode
    else info.versionCode.toLong()
}

@Suppress("DEPRECATION")
private fun packageSigningFlags(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES
    else PackageManager.GET_SIGNATURES

@Suppress("DEPRECATION")
private fun packageSigningCertificateDigests(info: PackageInfo): Set<String> {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        info.signingInfo?.apkContentsSigners?.toList().orEmpty()
    } else {
        info.signatures?.toList().orEmpty()
    }
    return signatures.map { signature ->
        MessageDigest.getInstance("SHA-256").digest(signature.toByteArray())
            .joinToString("") { "%02x".format(it) }
    }.toSet()
}

/**
 * Check the APK before Android's installer opens. This gives a useful error
 * inside Flopram if the download is stale, mislabelled or signed by a key
 * different from the currently installed app.
 */
private fun verifyDownloadedUpdate(context: android.content.Context, update: NativeUpdate, apk: File) {
    val packageManager = context.packageManager
    val signingFlags = packageSigningFlags()

    val candidate = packageManager.getPackageArchiveInfo(apk.absolutePath, signingFlags)
        ?: error("The downloaded file is not a valid Android application package.")
    require(candidate.packageName == context.packageName) {
        "This update is for a different app and cannot update Flopram."
    }
    require(candidate.versionName == update.version) {
        "The downloaded APK version does not match the update feed."
    }
    val candidateCode = packageVersionCode(candidate)
    require(candidateCode == update.versionCode.toLong()) {
        "The downloaded APK version code does not match the update feed."
    }

    val installed = packageManager.getPackageInfo(context.packageName, signingFlags)
    val installedCode = packageVersionCode(installed)
    require(candidateCode > installedCode) {
        "The downloaded APK is not newer than the installed app."
    }

    val currentCertificates = packageSigningCertificateDigests(installed)
    val candidateCertificates = packageSigningCertificateDigests(candidate)
    require(currentCertificates.isNotEmpty() && candidateCertificates.isNotEmpty() &&
        currentCertificates == candidateCertificates) {
        "This update was signed with a different certificate from your installed Flopram app. Installation was stopped to protect your app and data."
    }
}

@Composable
internal fun NativeUpdateCard() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var checking by remember { mutableStateOf(false) }
    var installing by remember { mutableStateOf(false) }
    var downloadBytes by remember { mutableLongStateOf(0L) }
    var downloadTotal by remember { mutableLongStateOf(-1L) }
    var downloadProgress by remember { mutableFloatStateOf(0f) }
    var update by remember { mutableStateOf<NativeUpdate?>(null) }
    var message by remember { mutableStateOf("Installed version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}).") }
    var error by remember { mutableStateOf(false) }
    // Holds a downloaded, verified APK while Android's "install unknown apps"
    // screen is open. When the user returns we open the installer immediately
    // instead of asking them to tap Update a second time.
    var pendingInstall by remember { mutableStateOf<File?>(null) }

    fun openInstaller(file: File) {
        val contentUri = FileProvider.getUriForFile(
            context, "${context.packageName}.fileprovider", file
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
        message = "Download complete. Android's installer is open — confirm to finish the update."
        pendingInstall = null
    }

    DisposableEffect(context) {
        val lifecycleOwner = context as? androidx.lifecycle.LifecycleOwner
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) {
                val file = pendingInstall
                val canInstall = Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
                    context.packageManager.canRequestPackageInstalls()
                if (file != null && canInstall) {
                    runCatching { openInstaller(file) }.onFailure { failure ->
                        pendingInstall = null
                        error = true
                        message = failure.message ?: "The update is downloaded but the installer could not open."
                    }
                }
            }
        }
        lifecycleOwner?.lifecycle?.addObserver(observer)
        onDispose { lifecycleOwner?.lifecycle?.removeObserver(observer) }
    }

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
        if (installing) {
            LinearProgressIndicator(
                progress = downloadProgress,
                modifier = Modifier.fillMaxWidth(),
                color = FlopramPalette.accent,
                trackColor = FlopramPalette.surface
            )
            Text(
                if (downloadTotal > 0L) {
                    "Downloaded ${downloadBytes / 1024} KB of ${downloadTotal / 1024} KB"
                } else {
                    "Downloaded ${downloadBytes / 1024} KB"
                },
                color = FlopramPalette.textSecondary,
                fontSize = 11.sp
            )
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
                            downloadBytes = 0L
                            downloadTotal = -1L
                            downloadProgress = 0f
                            message = "Downloading Flopram ${available.version}…"
                            val file = File(context.cacheDir, "updates/Flopram-${available.version}.apk")
                            downloadNativeUpdate(available, file) { downloaded, total ->
                                downloadBytes = downloaded
                                downloadTotal = total
                                if (total > 0L) downloadProgress = (downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                            }
                            message = "Download complete. Verifying the update…"
                            verifyDownloadedUpdate(context, available, file)
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                                !context.packageManager.canRequestPackageInstalls()
                            ) {
                                // Resume the install automatically as soon as
                                // the user returns from the permission screen.
                                pendingInstall = file
                                message = "Download complete. Allow Flopram to install updates; the installer opens automatically when you return."
                                context.startActivity(
                                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
                                        .setData(Uri.parse("package:${context.packageName}"))
                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            } else {
                                openInstaller(file)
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
