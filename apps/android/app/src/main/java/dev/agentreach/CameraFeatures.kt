package dev.agentreach

import android.hardware.camera2.CameraCharacteristics as Keys
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop

/** Hardware capabilities only. A supported control does not prove the frame used it. */
data class CameraFeatures(
    val hardwareLevel: Int?,
    val exposureLock: Boolean,
    val whiteBalanceLock: Boolean,
    val allowFocus: Boolean,
    val hdr: Boolean?
) {
    companion object {
        fun of(level: Int?, ae: Boolean?, awb: Boolean?, modes: IntArray?, minFocus: Float?,
               sceneModes: IntArray?) = CameraFeatures(
            level, ae == true, awb == true,
            level != null && level != Keys.INFO_SUPPORTED_HARDWARE_LEVEL_LEGACY &&
                modes?.contains(Keys.CONTROL_AF_MODE_OFF) == true &&
                minFocus != null && minFocus.isFinite() && minFocus > 0,
            sceneModes?.contains(Keys.CONTROL_SCENE_MODE_HDR)
        )
    }
}

@androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
fun cameraFeatures(info: Camera2CameraInfo): CameraFeatures {
    fun <T> read(key: Keys.Key<T>) = runCatching { info.getCameraCharacteristic(key) }.getOrNull()
    return CameraFeatures.of(
        read(Keys.INFO_SUPPORTED_HARDWARE_LEVEL),
        read(Keys.CONTROL_AE_LOCK_AVAILABLE),
        read(Keys.CONTROL_AWB_LOCK_AVAILABLE),
        read(Keys.CONTROL_AF_AVAILABLE_MODES),
        read(Keys.LENS_INFO_MINIMUM_FOCUS_DISTANCE),
        read(Keys.CONTROL_AVAILABLE_SCENE_MODES)
    )
}
