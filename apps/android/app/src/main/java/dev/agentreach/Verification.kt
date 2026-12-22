package dev.agentreach

import java.time.Instant
import kotlin.math.abs
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Local-only capture evidence. Never keep camera frames or vendor identifiers. */
@Serializable
data class BurstEvidence(
    val readings: List<Reading>,
    val exposureLockRequested: Boolean,
    val whiteBalanceLockRequested: Boolean,
    val frameWidth: Int,
    val frameHeight: Int,
    val acquisitionMs: Long
) {
    init {
        require(gate(readings) == Gate.ACCEPT)
        require(frameWidth > 0 && frameHeight > 0 && frameWidth.toLong() * frameHeight <= 8_500_000)
        require(acquisitionMs >= 0)
    }

    val contrast get() = readings.map { it.contrast }.average()
    val detail get() = readings.map { it.detail }.average()

    fun matches(capture: Capture): Boolean =
        contrast == capture.contrast && detail == capture.detail

    fun sameSetup(other: BurstEvidence): Boolean =
        frameWidth == other.frameWidth && frameHeight == other.frameHeight &&
            exposureLockRequested == other.exposureLockRequested &&
            whiteBalanceLockRequested == other.whiteBalanceLockRequested

    fun encode(): String = Json.encodeToString(serializer(), this)

    fun notes(): String = buildString {
        append("AR1 session checked. 3 Y frames, ${frameWidth}x$frameHeight. ")
        append("AE lock requested $exposureLockRequested, AWB lock requested $whiteBalanceLockRequested. ")
        append("Contrast span ${readings.span { it.contrast }}, detail span ${readings.span { it.detail }}. ")
        append("Max clipping ${readings.maxOf { it.clipping }}. ")
        append("10–90% edge widths (target px) ${readings.map { it.edgeWidth }}. ")
        append("Camera and display combined. HDR/gamma unknown. Spans describe this burst only.")
    }
}

data class Observation(val profile: Profile, val burst: BurstEvidence?) {
    init {
        if (burst != null) require(burst.matches(requireNotNull(profile.capture)))
    }
}

enum class ComparisonStatus {
    MISSING_EVIDENCE, DIFFERENT_SETUP, INVALID_ORDER, UNCONFIRMED,
    INCONCLUSIVE, WITHIN_BAND, HIGHER_SIGNAL, LOWER_SIGNAL
}

data class Difference(val mean: Double, val low: Double, val high: Double)

data class Comparison(
    val status: ComparisonStatus,
    val contrast: Difference? = null,
    val detail: Difference? = null
)

// The exploratory deadband matches web checkPair. Test all nine pairwise differences
// as a sensitivity check. The three consecutive frames are correlated.
private const val BAND = 0.02
private const val EPSILON = 1e-12

fun compareBursts(
    baseline: Observation,
    repeat: Observation,
    intervention: String,
    confirmed: Boolean
): Comparison {
    val a = baseline.profile
    val b = repeat.profile
    val first = baseline.burst
    val second = repeat.burst
    if (first == null || second == null || a.capture == null || b.capture == null)
        return Comparison(ComparisonStatus.MISSING_EVIDENCE)
    if (a.revisionId == b.revisionId || Instant.parse(a.createdAt) >= Instant.parse(b.createdAt))
        return Comparison(ComparisonStatus.INVALID_ORDER)
    if (a.name != b.name || a.screenWidthM != b.screenWidthM || a.distanceM != b.distanceM ||
        a.offsetM != b.offsetM || a.capture.session != b.capture.session ||
        a.capture.device != b.capture.device || !first.sameSetup(second))
        return Comparison(ComparisonStatus.DIFFERENT_SETUP)
    if (intervention.isBlank() || !confirmed) return Comparison(ComparisonStatus.UNCONFIRMED)

    fun difference(signal: (Reading) -> Double): Difference {
        val before = first.readings.map(signal)
        val after = second.readings.map(signal)
        return Difference(after.average() - before.average(), after.min() - before.max(), after.max() - before.min())
    }

    val contrast = difference { it.contrast }
    val detail = difference { it.detail }
    val signals = listOf(contrast, detail)
    val status = when {
        signals.all { abs(it.low) <= BAND + EPSILON && abs(it.high) <= BAND + EPSILON } ->
            ComparisonStatus.WITHIN_BAND
        signals.any { it.low > BAND + EPSILON } && signals.all { it.low >= -BAND - EPSILON } ->
            ComparisonStatus.HIGHER_SIGNAL
        signals.any { it.high < -BAND - EPSILON } && signals.all { it.high <= BAND + EPSILON } ->
            ComparisonStatus.LOWER_SIGNAL
        else -> ComparisonStatus.INCONCLUSIVE
    }
    return Comparison(status, contrast, detail)
}
