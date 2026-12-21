package dev.agentreach

import org.junit.Assert.*
import org.junit.Test

class TargetTest {
    private fun pattern(dark: Int = 20, light: Int = 220, step: Int = 0): ByteArray {
        val bytes = ByteArray(1600 * 900) { light.toByte() }
        fun paint(x:Int,y:Int,w:Int,h:Int) {
            repeat(h) { bytes.fill(dark.toByte(), (it+y)*1600+x, (it+y)*1600+x+w) }
        }
        listOf(40,1480).forEach { x -> listOf(40,780).forEach { y -> paint(x,y,80,80) } }
        paint(300,300,200,200)
        paint(960,70,10,48)
        paint(1270,70,10,48)
        repeat(16) { paint(800+it*16+step,300,8,200) }
        repeat(200) { y ->
            for(x in 1120..1270) {
                val t = ((x-1220.0-y*.09)/10 + .5).coerceIn(0.0,1.0)
                bytes[(300+y)*1600+x] = (dark+(light-dark)*t).toInt().toByte()
            }
        }
        return bytes
    }
    @Test fun rectifiedBarsAndEdge() {
        val result = analyzeRectified(sequenceOf(pattern(),pattern(),pattern()),8.0,"80000001")
        assertEquals(Gate.ACCEPT,result.gate)
        assertEquals(200.0/240,result.readings.first().contrast,1e-6)
        assertEquals(200.0/240,result.readings.first().detail,1e-6)
        assertEquals(8.0,result.readings.first().edgeWidth!!,.5)
    }
    @Test fun rejectsWrongSessionMovementClippingAndOcclusion() {
        val good = pattern()
        val bad = good.copyOf()
        bad.fill(220.toByte(),0,130*1600)
        fun evaluate(b: ByteArray, session: String = "80000001") =
            analyzeRectified(sequenceOf(good,b,good),8.0,session).gate
        assertEquals(Gate.MISALIGNED,evaluate(bad))
        assertEquals(Gate.UNSTABLE,evaluate(pattern(step=4)))
        assertEquals(Gate.CLIPPED,evaluate(pattern(0)))
        assertEquals(Gate.SESSION,evaluate(good,"80000000"))
    }
    @Test fun geometryForms() {
        val form=Form("Hall","ABCD12EF","3,5","12","-1.5")
        assertTrue(form.valid)
        assertFalse(form.copy(session="123").valid)
        assertFalse(form.copy(offset="80").valid)
        assertFalse(form.copy(width="-3").valid)
    }
}

