package dev.agentreach

import java.time.Instant
import kotlinx.serialization.Serializable

@Serializable
enum class EvidenceType { measured, calculated, user_provided, model_estimated, simulated, unknown }

@Serializable
enum class MeasurementQuality { valid, valid_with_limitations, insufficient, recapture_required, unsupported }

@Serializable
enum class RelativeUnit { arcmin, m, mm, deg, ratio, px }

@Serializable
data class Interval(val low: Double, val high: Double) {
    init { require(low.isFinite() && high.isFinite() && low <= high) }
}

@Serializable
data class Measurement(
    val schemaVersion: Int,
    val measurementId: String,
    val metric: String,
    val value: Double?,
    val unit: RelativeUnit,
    val method: String,
    val evidenceType: EvidenceType,
    val measurementQuality: MeasurementQuality,
    val sourceInputs: List<String>,
    val uncertainty: Interval?,
    val limitations: List<String>,
    val createdAt: String
) {
    init {
        require(schemaVersion == 1 && measurementId.isNotBlank() && metric.isNotBlank() && method.isNotBlank())
        require(createdAt.endsWith("Z"))
        Instant.parse(createdAt)
        require((evidenceType == EvidenceType.unknown) == (value == null))
        if (value == null) {
            require(uncertainty == null && measurementQuality != MeasurementQuality.valid &&
                measurementQuality != MeasurementQuality.valid_with_limitations)
        } else {
            require(value.isFinite())
            require(uncertainty == null || value in uncertainty.low..uncertainty.high)
        }
    }
}
