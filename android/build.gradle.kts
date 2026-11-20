plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.23" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "1.9.23" apply false
}

tasks.register("wrapper") {
    description = "Generates the Gradle wrapper. CI uses the Gradle 8.7 distribution via gradle/actions/setup-gradle."
}
