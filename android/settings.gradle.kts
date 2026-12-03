pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
    plugins {
        id("com.android.application") version "8.7.3"
        id("org.jetbrains.kotlin.android") version "2.1.0"
        id("org.jetbrains.kotlin.plugin.compose") version "2.1.0"
        id("org.jetbrains.kotlin.jvm") version "2.1.0"
        id("com.google.devtools.ksp") version "2.1.0-1.0.29"
    }
}

val coreOnly = providers.gradleProperty("coreOnly").isPresent

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        if (!coreOnly) google()
        mavenCentral()
    }
}

rootProject.name = "aturan-autotrack"
include(":core")
// -PcoreOnly builds just the pure-Kotlin detector (useful where the Android SDK isn't installed).
if (!coreOnly) {
    include(":app")
}
