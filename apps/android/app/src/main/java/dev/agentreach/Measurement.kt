package dev.agentreach

import java.time.Instant
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.atan

@Serializable
data class Capture(
    val pattern: String,
    val session: String,
    val device: String,
    val contrast: Double,
    val detail: Double,
    val quality: String,
    val notes: String
) {
    init {
        require(pattern == "AR1" && quality == "valid_with_limitations")
        require(session.length in 1..64 && device.length in 1..100 && notes.length in 1..500)
        require(contrast in 0.0..1.0 && detail in 0.0..1.0)
    }
}

@Serializable
data class Profile(
    val schemaVersion: Int,
    val name: String,
    val revisionId: String,
    val createdAt: String,
    val isDemo: Boolean,
    val screenWidthM: Double,
    val distanceM: Double,
    val offsetM: Double,
    val capture: Capture?
) {
    init {
        require(schemaVersion == 1 && name.isNotBlank() && name.length <= 80)
        require(revisionId.isNotBlank() && revisionId.length <= 80 && createdAt.endsWith("Z"))
        Instant.parse(createdAt)
        require(!isDemo || capture == null)
        require(screenWidthM in 1.0..12.0 && distanceM in 1.0..60.0 && offsetM in -12.0..12.0)
    }
    fun encode() = Json.encodeToString(serializer(), this)
}

fun decode(payload: String): Profile {
    require(payload.length <= 16384)
    return Json.decodeFromString(Profile.serializer(), payload)
}

fun angular(heightMm: Double, distanceM: Double): Double {
    require(heightMm.isFinite() && heightMm > 0 && distanceM.isFinite() && distanceM > 0)
    return Math.toDegrees(2 * atan(heightMm * 0.0005 / distanceM)) * 60
}

fun michelson(light: Double, dark: Double): Double? {
    if (!(light + dark).isFinite() || dark !in 0.0..light || light + dark <= 1e-12) return null
    return (light - dark) / (light + dark)
}

enum class Gate { ACCEPT, INCOMPLETE, CLIPPED, UNSTABLE, PERSPECTIVE, MISALIGNED, SESSION, DETAIL, UNSUPPORTED }
@Serializable
data class Reading(val contrast: Double, val detail: Double, val clipping: Double, val strokePx: Double,
                   val edgeWidth: Double? = null)
data class Result(val gate: Gate, val readings: List<Reading> = emptyList())

fun List<Reading>.span(metric: (Reading) -> Double) = maxOf(metric) - minOf(metric)

// Engineering screening thresholds only. They have no calibrated human performance interpretation.
fun gate(frames: List<Reading>): Gate = when {
    frames.size != 3 -> Gate.INCOMPLETE
    frames.any {
        it.contrast !in 0.0..1.0 || it.detail !in 0.0..1.0 || it.clipping !in 0.0..1.0 ||
            !it.strokePx.isFinite() || it.edgeWidth?.let { w -> !w.isFinite() || w <= 0 } == true
    } -> Gate.UNSUPPORTED
    frames.any { it.clipping > .05 } -> Gate.CLIPPED
    frames.any { it.strokePx < 2.0 || it.detail < .03 } -> Gate.DETAIL
    frames.all { it.edgeWidth != null } && frames.span { it.edgeWidth!! } > 2.0 -> Gate.UNSTABLE
    frames.span { it.contrast } > .06 || frames.span { it.detail } > .08 -> Gate.UNSTABLE
    else -> Gate.ACCEPT
}


