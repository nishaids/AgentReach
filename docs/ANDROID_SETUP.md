# AgentReach Android

Use JDK 21, Gradle 8.13 (wrapper), SDK platform android-36.1, Android Build Tools 36.0.0 and platform tools. The app targets API 36 and requires API 26 or later. Android Studio's SDK Manager installs the SDK packages. The first Gradle build downloads dependencies. No service credentials are needed.

From the repository root in PowerShell, run

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Set-Location apps/android
.\gradlew.bat testDebugUnitTest assembleDebug assembleDebugAndroidTest
.\gradlew.bat lintDebug --max-workers=1
python test_migration.py
& "$env:ANDROID_HOME\build-tools\36.0.0\aapt.exe" dump permissions app/build/outputs/apk/debug/app-debug.apk
```

Use the actual SDK path if installed elsewhere. The migration check uses generated debug migration SQL after building, Python 3 and host SQLite. JVM tests use synthetic images and shared golden fixtures and write app/build/synthetic-profile.json.

On a dedicated test device or configured emulator, use

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" devices
.\gradlew.bat connectedDebugAndroidTest
.\gradlew.bat installDebug
& "$env:ANDROID_HOME\platform-tools\adb.exe" shell am start -n dev.agentreach/.MainActivity
```

## Capture and exchange

Open /calibrate on Web. Fit the entire AR1 image to the screen. Measure the active target width, perpendicular distance to the screen plane and lateral offset in metres. Enter the eight-character session code. Brace the phone, include all four markers and check the marker centers before saving. Frames remain in memory during review. Discard or finish the capture to release frame references. History exports JSON via the document picker or shares text deliberately. For repeat measurements reuse the same session and device.

Camera2 reports advertised AE, white balance lock, hardware level, manual focus and HDR scene mode support. Only the existing AE control is wired. A successful lock request cannot certify exposure or disable postprocessing. The AR1 detector uses square contours and verifies the 32-bit session strip. The separate arucoCorners function accepts four 4x4_50 markers (IDs 0–3 clockwise from top left) for other targets.

The fixed-transform burst checks three frames for marker alignment, session, perspective, sample density, clipping, movement and repeatability. Contrast and detail use Y-plane Michelson modulation of solid patches and bars. A nominal slanted edge is binned at half a target pixel for approximate 10–90% width. An unavailable edge estimate stays null. Values combine optics, exposure, camera processing, display and target scaling. No calibrated luminance or recognition inference is available. Thresholds need physical evaluation.

## Local staging boundary

Room v2 automatically migrates v1 entries. The headless stageLocalSync API requires a confirmed caller and a non-demo profile revision. Reuse the operation ID across retries. [WorkManager 2.12.0](https://developer.android.com/jetpack/androidx/releases/work) receives only that ID. Its unconstrained one-time job validates the record. Deleting an entry revokes its pending operations. Reading ready(id) yields the current profile and baseRevision. No HTTP transport, background camera, token storage or automatic submission exists. A future sender would need fresh confirmation, authorization and idempotent acknowledgment before cleanup.

The manifest removes WorkManager's network-state, wake-lock, foreground-service and boot permissions. Scheduling across reboots is unverified. AndroidX also declares an app-scoped signature permission for nonexported receivers. CAMERA is the only platform permission. On-device tests remain necessary for scheduling, Room behavior, OpenCV and the capture chain.
