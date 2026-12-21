package dev.agentreach

import androidx.room.Room
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.opencv.core.Mat
import org.opencv.objdetect.Objdetect

class AdapterTest {
    @Test fun localSyncRevocation() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(
            InstrumentationRegistry.getInstrumentation().targetContext, Store::class.java).build()
        try {
            val p = Profile(1,"Lab","local","2026-01-02T01:00:00Z",false,5.0,7.0,0.0,null)
            val op = PendingSync("op-id","room-42",p.revisionId,"earlier")
            db.history().add(Entry(p.revisionId,p.createdAt,p.encode()))
            db.queue().stage(op)
            db.queue().stage(op)
            assertNull(db.queue().ready(op.id))
            assertTrue(db.queue().validate(op.id))
            assertEquals(p,db.queue().ready(op.id)?.profile)
            db.history().remove(p.revisionId)
            assertNull(db.queue().pending(op.id))
        } finally { db.close() }
    }

    @Test fun arucoCornerMapping() {
        assertTrue(initializeVision())
        val dict = Objdetect.getPredefinedDictionary(Objdetect.DICT_4X4_50)
        val bytes = ByteArray(1600 * 900) { 255.toByte() }
        val frame = Gray(1600,900,bytes)
        assertNull(arucoCorners(frame))
        val marker = Mat()
        try {
            reference.forEachIndexed { id,p ->
                Objdetect.generateImageMarker(dict,id,80,marker)
                val raw = ByteArray(80*80)
                marker.get(0,0,raw)
                repeat(80) { y ->
                    raw.copyInto(bytes,(p.y.toInt()-40+y)*1600 + p.x.toInt()-40,y*80,y*80+80)
                }
            }
            val points = arucoCorners(frame)!!
            assertTrue(points.zip(reference).all { (a,b) -> a.dist(b) < 2.0 })
        } finally { marker.release() }
    }
}
