import groovy.json.JsonSlurper
import java.util.Properties

plugins {
    id("com.android.application")
}

// From android/local.properties. -PsiteUrl=http://10.0.2.2:3101 points a test build at another server.
val local = Properties().apply { rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }
val siteUrl = (findProperty("siteUrl") as String?) ?: local.getProperty("siteUrl") ?: error("Set siteUrl in android/local.properties")

android {
    namespace = "app.studyplanner"
    compileSdk {
        version = release(36) { minorApiLevel = 1 }
    }
    defaultConfig {
        applicationId = "app.studyplanner"
        minSdk = 29
        targetSdk = 36
        versionCode = 3
        versionName = "1.2"
        buildConfigField("String", "SITE", "\"$siteUrl\"")

        // What the google-services plugin would generate. Without the file, push is off.
        val firebase = rootProject.file("google-services.json")
        if (firebase.exists()) {
            val json = JsonSlurper().parse(firebase) as Map<*, *>
            val project = json["project_info"] as Map<*, *>
            val client = (json["client"] as List<*>).map { it as Map<*, *> }.first {
                val info = (it["client_info"] as Map<*, *>)["android_client_info"] as Map<*, *>
                info["package_name"] == "app.studyplanner"
            }
            val key = (client["api_key"] as List<*>).first() as Map<*, *>
            resValue("string", "google_app_id", (client["client_info"] as Map<*, *>)["mobilesdk_app_id"] as String)
            resValue("string", "gcm_defaultSenderId", project["project_number"] as String)
            resValue("string", "project_id", project["project_id"] as String)
            resValue("string", "google_api_key", key["current_key"] as String)
        }
    }
    buildFeatures {
        buildConfig = true
        resValues = true
    }
    val signing = rootProject.file("signing.properties")
    if (signing.exists()) {
        val values = Properties().apply { signing.inputStream().use { load(it) } }
        signingConfigs.create("release") {
            storeFile = rootProject.file(values.getProperty("file"))
            storePassword = values.getProperty("password")
            keyAlias = values.getProperty("alias")
            keyPassword = values.getProperty("password")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.browser:browser:1.9.0")
    implementation("androidx.webkit:webkit:1.15.0")
    implementation("com.google.firebase:firebase-messaging:25.0.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}
