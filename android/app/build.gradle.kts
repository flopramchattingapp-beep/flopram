plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android") version "2.0.21"
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21"
}

android {
    namespace = "com.flopram.app"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.flopram.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 30801
        versionName = "3.8.1"
        testInstrumentationRunner = "com.flopram.app.flopram.test.HarnessInstrumentedRunner"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.android.compose.ui)
    implementation(libs.android.compose.material3)
    implementation(libs.android.compose.ui.tooling)
    implementation(libs.android.activity.compose)
    implementation(libs.android.core.ktx)
    implementation(libs.android.lifecycle.runtime.ktx)
    implementation(libs.android.lifecycle.viewmodel.compose)
    implementation(libs.android.appcompat)
    implementation(libs.android.navigation.compose)
    androidTestImplementation(libs.android.compose.ui.test.manifest)
}
