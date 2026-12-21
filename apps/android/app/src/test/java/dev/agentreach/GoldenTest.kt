package dev.agentreach

import java.io.File
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class GoldenTest {
    private val golden = Json.parseToJsonElement(File("../../../packages/fixtures/golden.json").readText()).jsonObject
    private fun JsonObject.n(key: String) = getValue(key).jsonPrimitive.double
    private fun JsonObject.array(key: String) = getValue(key).jsonArray.map { it.jsonPrimitive.double }
    private fun JsonObject.metres(key: String): Double {
        val length = getValue(key).jsonObject
        return metres(length.n("value"),length.getValue("unit").jsonPrimitive.content)
    }
    private fun fixtures(key: String) = golden.getValue(key).jsonArray.map { it.jsonObject }
    @Test fun crossClientParity() {
        val tolerance = golden.getValue("tolerance").jsonObject.n("arcmin_abs")
        for (f in fixtures("frontal_angular_height")) {
            assertEquals(f.n("expected_arcmin"),angular(f.metres("letter_height") * 1000,
                f.metres("viewing_distance")), tolerance)
        }
        for (f in fixtures("off_axis_vector_angle")) {
            assertEquals(f.n("expected_arcmin"),spanArcmin(f.array("eye_m"), f.array("p1_m"),
                f.array("p2_m")),tolerance)
        }
        for (f in fixtures("michelson_contrast")) {
            assertEquals(f.n("expected"),michelson(f.n("i_max"),f.n("i_min"))!!,1e-6)
        }
        for (f in fixtures("interval_feasibility")) {
            val interval = if (f["interval_arcmin"] == JsonNull) null else f.array("interval_arcmin")
            assertEquals(f.getValue("expected").jsonPrimitive.content,feasibility(interval, f.n("min_threshold_arcmin")).name)
        }
        for(f in fixtures("invalid_inputs")) {
            if("i_max" in f) assertNull(michelson(f.n("i_max"),f.n("i_min")))
            else assertThrows(IllegalArgumentException::class.java) {
                angular(f.n("letter_height_m") * 1000, f.n("viewing_distance_m"))
            }
        }
    }

    @Test fun rangeDirectionAndInvalidInputs() {
        val origin = listOf(0.0,0.0,0.0)
        assertThrows(IllegalArgumentException::class.java) { spanArcmin(origin,origin,origin) }
        assertThrows(IllegalArgumentException::class.java) { metres(4.0,"pt") }
        assertEquals(listOf(angular(30.0,12.0),angular(30.0,10.0)),angularBounds(30.0,10.0,12.0))
        assertThrows(IllegalArgumentException::class.java) { angularBounds(30.0,12.0,10.0) }
    }

    @Test fun unknownIsNotZero() {
        val missing = Measurement(1,"x","relative_contrast",null,RelativeUnit.ratio,
            "ar1", EvidenceType.unknown,MeasurementQuality.insufficient,emptyList(),null,
            listOf("No capture"),"2026-01-01T00:00:00Z")
        assertThrows(IllegalArgumentException::class.java) { missing.copy(value=0.0) }
        assertThrows(IllegalArgumentException::class.java) { missing.copy(measurementQuality=MeasurementQuality.valid) }
        val zero = missing.copy(value=0.0,evidenceType=EvidenceType.measured,
            measurementQuality=MeasurementQuality.valid_with_limitations,uncertainty=Interval(0.0,.1))
        assertEquals(zero,Json.decodeFromString<Measurement>(Json.encodeToString(Measurement.serializer(),zero)))
        assertThrows(IllegalArgumentException::class.java) { zero.copy(value=Double.NaN) }
        assertThrows(IllegalArgumentException::class.java) { zero.copy(value=.2) }
        assertThrows(IllegalArgumentException::class.java) { zero.copy(schemaVersion=5) }
    }
}
