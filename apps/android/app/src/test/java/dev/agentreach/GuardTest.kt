package dev.agentreach

import org.junit.Assert.*
import org.junit.Test

class GuardTest {
    @Test fun capabilityFallback() {
        val legacy = CameraFeatures.of(null,null,null,null,null,null)
        assertFalse(legacy.allowFocus)
        assertFalse(legacy.exposureLock)
        assertFalse(legacy.whiteBalanceLock)
        assertNull(legacy.hdr)
        val full = CameraFeatures.of(1,true,true,intArrayOf(0,1),2f,intArrayOf(18))
        assertTrue(full.allowFocus)
        assertTrue(full.exposureLock)
        assertTrue(full.whiteBalanceLock)
        assertTrue(full.hdr == true)
        assertFalse(CameraFeatures.of(1,true,true,intArrayOf(0),0f,null).allowFocus)
    }
    @Test fun malformedInputsFailClosed() {
        val f = Reading(.6,.6,.002,4.0)
        for (bad in listOf(f.copy(contrast=Double.NaN),f.copy(detail=1.5),f.copy(clipping=-1.0),
                f.copy(strokePx=Double.POSITIVE_INFINITY),f.copy(edgeWidth=Double.NaN))) {
            assertNotEquals(Gate.ACCEPT,gate(listOf(f,bad,f)))
        }
        val bad = ByteArray(3)
        assertEquals(Gate.INCOMPLETE,analyzeRectified(sequenceOf(bad),4.0,"A1234567").gate)
        assertEquals(Gate.SESSION,analyzeRectified(sequenceOf(bad),4.0,"bad").gate)
        assertEquals(Gate.INCOMPLETE,measure(List(3) { Gray(1600,900,bad) }, reference,"A1234567").gate)
        assertTrue(michelson(Double.MAX_VALUE,Double.MAX_VALUE/2.0) == null)
    }
    @Test fun localOnlyOperation() {
        val p = Profile(1,"Lab","local","2026-01-02T01:00:00Z",false,5.0,7.0,0.0,null)
        val op = PendingSync("op-id","room-42",p.revisionId,"earlier")
        assertEquals(p,op.body(p.encode()).profile)
        assertThrows(IllegalArgumentException::class.java) { op.copy(revisionId="other").body(p.encode()) }
        assertThrows(IllegalArgumentException::class.java) { op.copy(profileId="../x").body(p.encode()) }
        assertThrows(IllegalArgumentException::class.java) { op.body(p.copy(isDemo=true).encode()) }
    }
}
