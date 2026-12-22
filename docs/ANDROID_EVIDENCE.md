# Android measurement engineering record

## Scope and release checks

Local work on the camera, AR1, Room history, and v1 profile exchange. Physical display and participant validation are separate.

| User requirement | Baseline inspection | Planned check |
| --- | --- | --- |
| §7 Frame quality and uncertainty | Three-frame gate present, spread available only in free-form export notes | Review visible bounds and unstable input tests |
| §7 Controlled comparison | Browser supports a mean comparison. Android only repeats capture. | Local guarded pairing and conflicting-delta tests |
| §7 Device capabilities | Camera2 metadata is read, only AE is exposed | Supported AE and AWB, automatic fallback, hardware check |
| §10 Privacy and retention | Raw frames remain transient. History silently drops malformed profiles from the list. | Migration and deletion tests, explicit read failures, APK permission inspection |
| §12–13 Verification | No device attached or AVD configured during inspection | JVM, migration, instrumentation, lint, APK build |

## Tribunal before implementation

Professional tone. Single-chat simulated isolation. Sources inspected include the Android app, schema versions 1 and 2, its tests, web pattern and comparison rules, and measurement limits. Capture reliability has high stakes. Adding a nullable column is reversible through migration or backup. No hardware readings are available.

1. Advocate — Store accepted per-frame ratios and capture settings locally beside each saved profile. Use those readings for sensitivity checks. Include only the compact v1 fields in transfers. STATUS: SETTLED
2. Critic — Means can conceal overlapping bursts. An apparently uniform camera model can hide changes to exposure, processing or device. Parsing free-form notes as evidence could introduce incorrect deltas. STATUS: SETTLED
3. Judge — PROCEED WITH CONDITIONS. Retain the existing offline measurement chain. Add typed, nullable local evidence to Room. Require ordered records, matched setup, documented intervention and operator confirmation. Withhold directional claims when the observed ranges conflict or cross the decision threshold. Validate migration with generated SQL.
4. Devil’s Advocate — A three-frame range omits session drift and does not establish statistical uncertainty. Show this directly in the app and require independent repeat measurements on physical displays. VERDICT HOLDS

## Progress

- Reviewed existing capabilities, Android setup and tests. No attached device appeared in adb. The SDK contains API 37.0 x86_64 16 KiB images.


## Local evidence

Android Gradle completed testDebugUnitTest, lintDebug, assembleDebug and assembleDebugAndroidTest. The build log ended with BUILD SUCCESSFUL in 3m 20s. Host reports contained 18 JVM passes with zero failures or errors, including five verification tests. The generated debug APK was 157,906,186 bytes and the instrumentation APK 1,073,996 bytes. The separate Python generated-SQL migration test passed once. See [setup and device checks](ANDROID_SETUP.md).

No physical device was available. Instrumentation execution, verified exposure and focus behavior, independent repeated bursts across display types, capture percentiles, secure transfer on hardware and signed release checks remain outstanding. Camera differences describe the complete camera and display chain. They do not demonstrate human recognition or absolute luminance.
