plugins {
  id("com.android.application")
}

// The release's version (release.yml: APP_VERSION from its tag), else 0.0.0 on a machine.
val appVersion = System.getenv("APP_VERSION") ?: "0.0.0"
// The server the app signs in to unless told otherwise (`Session.kt`): `-PofficeServer=…` or
// OFFICE_SERVER for a self-hosted build, else the hosted office.
val officeServer = (findProperty("officeServer") as String?)?.takeIf { it.isNotEmpty() }
  ?: System.getenv("OFFICE_SERVER")?.takeIf { it.isNotEmpty() }
  ?: "https://office.bertro.dev"
// The signing key (release.yml, from the repository's secrets): without it the release builds
// unsigned. Keep the key – an app signed by another one does not update, it must be removed first.
val keystore = System.getenv("ANDROID_KEYSTORE")?.takeIf { it.isNotEmpty() }

android {
  namespace = "dev.bertro.office"
  compileSdk = 37

  defaultConfig {
    applicationId = "dev.bertro.office"
    minSdk = 30
    targetSdk = 37
    // 1.2.3 → 10203: each release above the one before.
    versionCode = appVersion.split(".").fold(0) { code, part -> code * 100 + part.toInt() }.coerceAtLeast(1)
    versionName = appVersion
    buildConfigField("String", "SERVER", "\"$officeServer\"")
  }

  signingConfigs {
    if (keystore != null) {
      create("release") {
        storeFile = file(keystore)
        storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
        keyAlias = System.getenv("ANDROID_KEY_ALIAS")
        keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      if (keystore != null) signingConfig = signingConfigs.getByName("release")
    }
  }

  buildFeatures {
    buildConfig = true
  }
}

dependencies {
  implementation("com.google.mlkit:digital-ink-recognition:19.0.0")
  implementation("androidx.webkit:webkit:1.18.0")
  implementation("androidx.browser:browser:1.10.0")
  implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
}
