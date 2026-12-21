package dev.agentreach

import kotlin.math.atan2
import kotlin.math.hypot

fun metres(value: Double, unit: String): Double {
    val scale = when (unit) {
        "mm" -> .001
        "cm" -> .01
        "m" -> 1.0
        "in" -> .0254
        "ft" -> .3048
        else -> throw IllegalArgumentException("Unknown length unit")
    }
    return (value * scale).also { require(it.isFinite() && it > 0) }
}

// Normalized vectors and atan2 avoid precision loss for small angular spans.
fun spanArcmin(eyeM: List<Double>, topM: List<Double>, bottomM: List<Double>): Double {
    fun direction(p: List<Double>): DoubleArray {
        require(p.size == 3 && eyeM.size == 3)
        val v = DoubleArray(3) { p[it] - eyeM[it] }
        val length = hypot(hypot(v[0], v[1]), v[2])
        require(length.isFinite() && length > 0)
        return DoubleArray(3) { v[it] / length }
    }
    val (a,b,c) = direction(topM)
    val (x,y,z) = direction(bottomM)
    val cross = hypot(hypot(b*z - c*y, c*x - a*z), a*y - b*x)
    return Math.toDegrees(atan2(cross, a*x+b*y+c*z)) * 60
}

fun angularBounds(heightMm: Double, nearM: Double, farM: Double): List<Double> {
    require(nearM <= farM)
    return listOf(angular(heightMm,farM),angular(heightMm,nearM))
}

enum class Feasibility { SATISFIED, VIOLATED, UNKNOWN }
fun feasibility(rangeArcmin: List<Double>?, minimumArcmin: Double): Feasibility = when {
    rangeArcmin == null || rangeArcmin.size != 2 || !minimumArcmin.isFinite() ||
        minimumArcmin < 0 || rangeArcmin.any { !it.isFinite() || it < 0 } || rangeArcmin[0] > rangeArcmin[1] -> Feasibility.UNKNOWN
    rangeArcmin[0] >= minimumArcmin -> Feasibility.SATISFIED
    rangeArcmin[1] < minimumArcmin -> Feasibility.VIOLATED
    else -> Feasibility.UNKNOWN
}

