package dev.agentreach

import org.junit.Assert.*
import org.junit.Test
import kotlin.random.Random

class VerificationTest {
    private val first = "2026-01-01T00:00:00Z"
    private val later = "2026-01-01T00:00:00.050Z"

    private fun burst(
        contrast: Double = .6,
        detail: Double = .5,
        span: Double = 0.0
    ) = BurstEvidence(
        listOf(-span / 2, 0.0, span / 2).map {
            Reading(contrast + it, detail + it, .002, 4.0, 2.0)
        }, true, false, 1920, 1080, 85
    )

    private fun pair(time: String, burst: BurstEvidence = burst()): Observation {
        val capture = Capture("AR1", "A1234567", "Synthetic test", burst.contrast, burst.detail,
            "valid_with_limitations", burst.notes())
        return Observation(Profile(1, "Hall", time, time, false, 4.0, 10.0, 0.0, capture), burst)
    }

    private fun status(repeat: Observation, baseline: Observation = pair(first)) =
        compareBursts(baseline, repeat, "Change lighting", true).status

    @Test fun setupAndOperatorChecksPrecedeComparison() {
        val a = pair(first)
        val b = pair(later)
        assertEquals(ComparisonStatus.UNCONFIRMED, compareBursts(a, b, "", true).status)
        assertEquals(ComparisonStatus.UNCONFIRMED, compareBursts(a, b, "Lighting", false).status)
        assertEquals(ComparisonStatus.MISSING_EVIDENCE, status(b.copy(burst = null)))
        assertEquals(ComparisonStatus.INVALID_ORDER, status(a, b))
        assertEquals(ComparisonStatus.INVALID_ORDER, status(a, a))
        val p = b.profile
        val c = requireNotNull(p.capture)
        for (bad in listOf(p.copy(name = "Lab"), p.copy(distanceM = 7.0), p.copy(screenWidthM = 6.0),
                p.copy(offsetM = .5), p.copy(capture = c.copy(session = "B1234567")),
                p.copy(capture = c.copy(device = "Other")))) {
            assertEquals(ComparisonStatus.DIFFERENT_SETUP, status(b.copy(profile = bad)))
        }
        val evidence = burst()
        for (changed in listOf(evidence.copy(frameWidth = 1280), evidence.copy(frameHeight = 720),
                evidence.copy(exposureLockRequested = false), evidence.copy(whiteBalanceLockRequested = true))) {
            assertEquals(ComparisonStatus.DIFFERENT_SETUP, status(pair(later, changed)))
        }
    }

    @Test fun allNineFramePairsDetermineTheOutcome() {
        assertEquals(ComparisonStatus.HIGHER_SIGNAL, status(pair(later, burst(.66))))
        assertEquals(ComparisonStatus.LOWER_SIGNAL, status(pair(later, burst(.55))))
        assertEquals(ComparisonStatus.INCONCLUSIVE, status(pair(later, burst(.67, .44))))
        assertEquals(ComparisonStatus.WITHIN_BAND, status(pair(later, burst(.62, .48))))
        assertEquals(ComparisonStatus.INCONCLUSIVE, status(pair(later, burst(.63, .5, .04))))
        assertEquals(ComparisonStatus.INCONCLUSIVE, status(pair(later, burst(.6, .5, .04)),
            pair(first, burst(.6, .5, .04))))
    }

    @Test fun randomizedDifferenceBoundsAgreeWithEnumeration() {
        val random = Random(183)
        fun sample() = burst(random.nextDouble(.2,.8), random.nextDouble(.2,.8), random.nextDouble(0.0,.05))
        repeat(500) {
            val before = sample()
            val after = sample()
            val comparison = compareBursts(pair(first, before), pair(later, after), "Lighting", true)
            val deltas = after.readings.flatMap { b -> before.readings.map { a -> b.contrast - a.contrast } }
            val delta = requireNotNull(comparison.contrast)
            assertEquals(deltas.min(), delta.low, 1e-12)
            assertEquals(deltas.max(), delta.high, 1e-12)
            assertEquals(deltas.average(), delta.mean, 1e-12)
        }
    }

    @Test fun localEvidenceRoundTripAndLegacyRecovery() {
        val current = pair(later, burst(span = .03))
        val p = current.profile
        assertTrue(requireNotNull(p.capture).notes.length in 1..500)
        val row = Entry(p.revisionId, later, p.encode(), current.burst!!.encode())
        val old = pair(first).profile
        val legacy = Entry(old.revisionId, first, old.encode())
        val history = readHistory(listOf(legacy, row, Entry("unreadable", first, "{}")))
        assertEquals(1, history.unreadable)
        assertEquals(current, history.observations.first())
        assertNull(history.observations.last().burst)
        assertFalse(p.encode().contains("readings"))
        assertEquals(p, decode(p.encode()))
        for (bad in listOf("{", burst(.2).encode())) {
            val result = readHistory(listOf(row.copy(burstJson = bad)))
            assertEquals(1, result.unreadable)
            assertEquals(p, result.observations.single().profile)
            assertNull(result.observations.single().burst)
        }
    }

    @Test fun edgeVariationAndInvalidEvidenceAreRejected() {
        val b = burst()
        val readings = b.readings.toMutableList()
        readings[1] = readings[1].copy(edgeWidth = 5.0)
        assertEquals(Gate.UNSTABLE, gate(readings))
        assertThrows(IllegalArgumentException::class.java) { b.copy(readings = readings) }
        assertThrows(IllegalArgumentException::class.java) { b.copy(acquisitionMs = -1L) }
        assertThrows(IllegalArgumentException::class.java) { b.copy(frameHeight = Int.MAX_VALUE) }
    }
}
