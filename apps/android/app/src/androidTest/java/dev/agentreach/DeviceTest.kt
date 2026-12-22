package dev.agentreach

import android.Manifest
import androidx.activity.compose.setContent
import android.content.pm.PackageManager
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.room.Room
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class DeviceTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext

    @Test fun privacyAndNavigation() {
        val permission = context.checkSelfPermission(Manifest.permission.CAMERA)
        ui.onNodeWithText("Measure").assertIsDisplayed()
        ui.onNodeWithText("History").performClick()
        ui.onNodeWithText("History").assertIsDisplayed()
        assertEquals(permission, context.checkSelfPermission(Manifest.permission.CAMERA))
    }

    @Test fun offlineStorage() = runBlocking {
        val db = Room.inMemoryDatabaseBuilder(context, Store::class.java).build()
        try {
            val row = Entry("a", "2025-01-01T00:00:00Z", "{}")
            db.history().add(row)
            assertEquals(listOf(row), db.history().observe().first())
            db.history().remove("a")
            assertTrue(db.history().observe().first().isEmpty())
        } finally { db.close() }
    }

    @Test fun comparisonRequiresConfirmation() {
        fun observation(value: Double, second: Int): Observation {
            val evidence = BurstEvidence(List(3) { Reading(value, .5, .002, 4.0) },
                false, false, 1600, 900, 90)
            val capture = Capture("AR1", "ABCD1234", "Synthetic", evidence.contrast, evidence.detail,
                "valid_with_limitations", evidence.notes())
            val profile = Profile(1, "Lab", "local-$second", "2026-01-01T00:00:0${second}Z", false,
                5.0, 7.0, 0.0, capture)
            return Observation(profile, evidence)
        }
        val baseline = observation(.5, 1)
        val repeat = observation(.7, 2)
        ui.runOnUiThread {
            ui.activity.setContent { ComparisonPanel(baseline, repeat) {} }
        }
        ui.onNodeWithText(context.getString(R.string.confirm_pair)).assertExists()
        ui.onNode(hasSetTextAction()).performTextInput("Dimmed the room lights")
        ui.onNode(isToggleable()).performClick()
        ui.onNodeWithText(context.getString(R.string.higher_signal)).assertExists()
        ui.onNode(hasSetTextAction()).performTextClearance()
        ui.onNodeWithText(context.getString(R.string.higher_signal)).assertDoesNotExist()
    }

    @Test fun syntheticTarget() {
        val bytes = ByteArray(1600 * 900) { 220.toByte() }
        fun dark(x:Int,y:Int,w:Int,h:Int) {
            repeat(h) { bytes.fill(20, (it+y)*1600+x, (it+y)*1600+x+w) }
        }
        listOf(40,1480).forEach { x -> listOf(40,780).forEach { y -> dark(x,y,80,80) } }
        dark(300,300,200,200)
        repeat(16) { dark(800+it*16,300,8,200) }
        val frame = Gray(1600,900,bytes)
        assertTrue(initializeVision())
        val corners = markers(frame)!!
        val frames = listOf(frame,frame,frame)
        assertEquals(Gate.SESSION,measure(frames,corners,"10000000").gate)
        val result = measure(frames,corners,"00000000")
        assertEquals(Gate.ACCEPT,result.gate)
        assertEquals(200.0/240.0,result.readings.first().contrast,0.02)
        assertEquals(200.0/240.0,result.readings.first().detail,0.03)
        dark(800,300,256,200)
        assertNotEquals(Gate.ACCEPT,measure(frames,corners,"00000000").gate)
    }
}
