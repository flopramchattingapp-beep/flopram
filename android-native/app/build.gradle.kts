plugins {
    id("com.android.application")
    id("com.google.gms.google-services")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.flopram.nativeapp"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.flopram.app"
        minSdk = 26
        targetSdk = 35
        versionCode = (project.findProperty("nativeVersionCode") as String?)?.toInt() ?: 50110
        versionName = project.findProperty("nativeVersionName") as String? ?: "4.4.7"
        // Match the existing Capacitor client's API route: phones use Vercel's
        // same-origin API rewrite to avoid device-side Render DNS failures.
        // 4.4.5 — the REST base points at Render directly. The API server runs
        // on Render; flopram.vercel.app only proxies /api to it (see
        // client/next.config.mjs rewrites), and Vercel's new edge ranges
        // (216.198.79.0/24, 64.29.17.0/24) are unreachable from the user's
        // region — MTN Rwanda reports list 216.198.79.131, the exact IP in
        // the login "Failed to connect" error, with TCP/443 timing out
        // before TLS. Uploads and the socket already used Render.
        buildConfigField("String", "API_BASE_URL", "\"https://flopram.onrender.com/api/\"")
        // Multipart uploads above 4 MiB bypass Vercel's proxy body limit.
        buildConfigField("String", "UPLOAD_API_BASE_URL", "\"https://flopram.onrender.com/api/\"")
        // Socket.IO stays direct: the Vercel socket rewrite has a known 308 upgrade issue.
        buildConfigField("String", "SOCKET_BASE_URL", "\"https://flopram.onrender.com\"")
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-ui:1.5.1")
    implementation("androidx.media3:media3-transformer:1.5.1")
    // WebRTC is bundled with a prebuilt libjingle so calls do not depend on a
    // system WebView or an external calling provider.
    implementation("io.getstream:stream-webrtc-android:1.3.8")
    implementation("io.socket:socket.io-client:2.1.1") {
        // Android supplies org.json; bundling the desktop artifact causes
        // duplicate-class warnings and inconsistent behaviour on device.
        exclude(group = "org.json", module = "json")
    }
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("com.squareup.okhttp3:okhttp-dnsoverhttps:4.12.0")
    implementation(platform("com.google.firebase:firebase-bom:34.0.0"))
    implementation("com.google.firebase:firebase-messaging")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
