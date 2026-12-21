package dev.agentreach

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import kotlinx.serialization.json.*

class MeasurementTest {
    @Test fun golden() {
        val f = Json.parseToJsonElement(File("../../../packages/fixtures/geometry.json").readText()).jsonObject
        fun n(key: String) = f.getValue(key).jsonPrimitive.double
        assertEquals(n("arcmin"), angular(n("heightMm"), n("distanceM")), n("tolerance"))
        assertTrue(angular(30.0, 1.0) > angular(30.0, 10.0))
    }
    @Test fun invalidMeasurements() {
        listOf(0.0, -1.0, Double.NaN, Double.POSITIVE_INFINITY).forEach {
            assertNull(runCatching { angular(it, 1.0) }.getOrNull())
            assertNull(runCatching { angular(1.0, it) }.getOrNull())
        }
        assertNull(michelson(0.0, 0.0))
        assertNull(michelson(1.0, 2.0))
        assertEquals(0.8, michelson(90.0, 10.0)!!, 1e-6)
    }
    @Test fun profileRoundTrip() {
        val profile = Profile(1,"Synthetic test fixture","fixture","2026-01-01T00:00:00Z",false,4.0,8.0,0.0,
            Capture("AR1","A1234DEF","Synthetic JVM",0.75,0.4,"valid_with_limitations","Synthetic fixture only"))
        val payload = profile.encode()
        assertEquals(profile, decode(payload))
        File("build").resolve("synthetic-profile.json").writeText(payload)
        assertNull(runCatching { decode(payload.replace("AR1", "AR2")) }.getOrNull())
        assertNull(runCatching { profile.copy(isDemo=true) }.getOrNull())
        assertNull(runCatching { profile.copy(distanceM=0.0) }.getOrNull())
        assertNull(runCatching { profile.copy(schemaVersion=2) }.getOrNull())
    }
    @Test fun burstGate() {
        val f = Reading(0.8, 0.5, 0.01, 3.0)
        assertEquals(Gate.ACCEPT, gate(listOf(f,f,f)))
        assertEquals(Gate.UNSTABLE, gate(listOf(f,f.copy(detail=0.7),f)))
        assertEquals(Gate.CLIPPED, gate(listOf(f.copy(clipping=0.9),f,f)))
        assertEquals(Gate.INCOMPLETE, gate(listOf(f,f)))
    }
}

