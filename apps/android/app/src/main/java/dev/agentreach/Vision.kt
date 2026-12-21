package dev.agentreach

import org.opencv.android.OpenCVLoader
import org.opencv.core.*
import org.opencv.imgproc.Imgproc
import kotlin.math.*

data class Gray(val width: Int, val height: Int, val bytes: ByteArray)
data class XY(val x: Double, val y: Double) {
    fun dist(b: XY) = hypot(x-b.x,y-b.y)
}
val reference = listOf(XY(80.0,80.0), XY(1520.0,80.0), XY(1520.0,820.0), XY(80.0,820.0))

fun initializeVision() = runCatching { OpenCVLoader.initLocal() }.getOrDefault(false)

private inline fun <T: Mat,R> T.scoped(work: (T) -> R) = try { work(this) } finally { release() }
private inline fun <R> Gray.read(work: (Mat) -> R) = Mat(height,width,CvType.CV_8UC1).scoped {
    require(width*height == bytes.size)
    it.put(0,0,bytes)
    work(it)
}

fun markers(frame: Gray): List<XY>? = frame.read { image ->
    val contours = mutableListOf<MatOfPoint>()
    try {
        Mat().scoped { mask ->
            Imgproc.threshold(image,mask,0.0,255.0,Imgproc.THRESH_BINARY_INV or Imgproc.THRESH_OTSU)
            Mat().scoped {
                Imgproc.findContours(mask,contours,it,Imgproc.RETR_LIST,Imgproc.CHAIN_APPROX_SIMPLE)
            }
        }
        val candidates = contours.mapNotNull {
            val r = Imgproc.boundingRect(it)
            if (r.width !in 10..(frame.width/9) || r.height !in 10..(frame.height/5) ||
                r.width.toDouble()/r.height !in .55..1.8 ||
                Imgproc.contourArea(it) < .68*r.area()) return@mapNotNull null
            XY(r.x + r.width*.5,r.y + r.height*.5)
        }
        val found = reference.map { point ->
            val corner = XY(if(point.x<800) 0.0 else frame.width.toDouble(),
                if(point.y<450) 0.0 else frame.height.toDouble())
            candidates.minByOrNull { it.dist(corner) } ?: return null
        }
        found.takeIf { it.distinct().size == 4 }
    } finally { contours.forEach { it.release() } }
}

private fun List<XY>.points() = MatOfPoint2f(*map { Point(it.x,it.y) }.toTypedArray())

private fun strokeSize(frame: Gray, quad: List<XY>): Double? {
    if(quad.size != 4 || quad.any { it.x !in 0.0..frame.width.toDouble() || it.y !in 0.0..frame.height.toDouble() })
        return null
    val scales = quad.indices.map { i ->
        val p = quad[i]
        val q = quad[(i+1)%4]
        val r = quad[(i+2)%4]
        if ((q.x-p.x)*(r.y-p.y) - (q.y-p.y)*(r.x-p.x) < .04*frame.width*frame.height)
            return null
        p.dist(q) / (if(i%2 == 0) 1440.0 else 740.0)
    }
    if (scales.max()/scales.min() > 1.8) return null
    return scales.min()*8
}

private fun rectify(frame: Gray, quad: List<XY>): ByteArray = frame.read { raw ->
    quad.points().scoped { source ->
        reference.points().scoped { target ->
            Imgproc.getPerspectiveTransform(source,target).scoped { h ->
                Mat().scoped { warped ->
                    Imgproc.warpPerspective(raw,warped,h,Size(1600.0,900.0),Imgproc.INTER_LINEAR,
                        Core.BORDER_CONSTANT,Scalar(128.0))
                    ByteArray(1600*900).also { warped.get(0,0,it) }
                }
            }
        }
    }
}

private fun ByteArray.pixel(x: Int,y: Int) = this[y*1600+x].toInt() and 255
private fun ByteArray.patch(x: Int, y: Int, width: Int, height: Int): Pair<Double, Double> {
    var sum = 0L
    var clipped = 0
    for (j in y until y+height) for (i in x until x+width) {
        val v = pixel(i,j)
        sum += v
        if (v !in 6..249) clipped++
    }
    val count = width.toDouble()*height
    return sum/count to clipped/count
}

// Bin samples relative to the nominal AR1 slant at half-pixel intervals.
private fun ByteArray.width1090(dark: Double, light: Double): Double? {
    val counts = IntArray(120)
    val sums = DoubleArray(120)
    for(y in 325 until 475) for(x in 1180..1279) {
        val edge = 1220.0 + .09*(y-300)
        val bin = floor(60 + 2*(x-edge)).toInt()
        if (bin in counts.indices) {
            counts[bin]++
            sums[bin] += (pixel(x,y)-dark)/(light-dark)
        }
    }
    val bins = sums.indices.map { sums[it]/counts[it] }
    if (bins.take(8).average() > .1 || bins.takeLast(8).average() < .9) return null
    val low = bins.indexOfFirst { it >= .1 }
    val high = bins.indexOfFirst { it >= .9 }
    return if (low >= 0 && high > low) (high-low)*.5 else null
}

// The same transform on all frames deliberately preserves shake, which re-fitting could conceal.
fun measure(frames: List<Gray>, quad: List<XY>, session: String): Result {
    if (frames.size != 3 || frames.any {
            it.width != frames[0].width || it.height != frames[0].height ||
            it.width <= 0 || it.height <= 0 || it.width.toLong()*it.height != it.bytes.size.toLong() ||
            it.bytes.size > 8_500_000
        }) return Result(Gate.INCOMPLETE)
    if (!session.matches(Regex("[0-9A-F]{8}"))) return Result(Gate.SESSION)
    val size = strokeSize(frames.first(),quad) ?: return Result(Gate.PERSPECTIVE)
    if (size < 2) return Result(Gate.DETAIL)
    return analyzeRectified(frames.asSequence().map { rectify(it,quad) },size,session)
}

internal fun analyzeRectified(images: Sequence<ByteArray>, size: Double, session: String): Result {
    if (!session.matches(Regex("[0-9A-F]{8}"))) return Result(Gate.SESSION)
    if (!size.isFinite() || size < 2.0) return Result(Gate.DETAIL)
    val readings = mutableListOf<Reading>()
    var previous: ByteArray? = null
    for (b in images) {
        if (b.size != 1600*900 || readings.size == 3) return Result(Gate.INCOMPLETE)
        val (dark,c1) = b.patch(320,320,160,160)
        val (light,c2) = b.patch(570,320,160,160)
        val clip = max(c1,c2)
        if (clip > .05) return Result(Gate.CLIPPED)
        if (light-dark < 20) return Result(Gate.MISALIGNED)
        for (p in reference) {
            val x = p.x.toInt()
            val y = p.y.toInt()
            val center = b.patch(x-23,y-23,46,46).first
            val rim = listOf(-57,57).flatMap { d ->
                listOf(b.patch(x+d-4,y-4,8,8).first,b.patch(x-4,y+d-4,8,8).first)
            }
            if (center > dark + .35*(light-dark) || rim.any { it-center < .35*(light-dark) })
                return Result(Gate.MISALIGNED)
        }
        val bits = List(32) { b.patch(963+10*it,80,4,28).first }
        val expected = session.toLong(16)
        if (bits.indices.any { i ->
            val value = (bits[i]-dark)/(light-dark)
            if ((expected shr (31-i)) and 1L == 1L) value > .4 else value < .6
        }) return Result(Gate.SESSION)
        previous?.let { prior ->
            var movement = 0.0
            for (y in 300 until 500 step 4) for(x in 800 until 1056)
                movement += abs(b.pixel(x,y)-prior.pixel(x,y))
            if (movement/(256*50) > .14*(light-dark)) return Result(Gate.UNSTABLE)
        }
        previous = b
        val bars = List(32) { b.patch(802+8*it,320,4,160).first }
        val pairs = bars.chunked(2)
        if(pairs.count { it.last() - it.first() > 4 } < 13) return Result(Gate.DETAIL)
        val detail = michelson(pairs.map { it.last() }.average(),pairs.map { it.first() }.average())
            ?: return Result(Gate.DETAIL)
        readings += Reading(michelson(light,dark) ?: return Result(Gate.MISALIGNED),detail,clip,size,
            b.width1090(dark,light))
    }
    return Result(gate(readings),readings)
}


// Optional 4x4_50 target with explicit TL, TR, BR, BL marker IDs 0 through 3.
// AR1 has solid markers and a session stripe, so it keeps its own detector.
fun arucoCorners(frame: Gray): List<XY>? = frame.read { image ->
    val dictionary = org.opencv.objdetect.Objdetect.getPredefinedDictionary(
        org.opencv.objdetect.Objdetect.DICT_4X4_50)
    val detector = org.opencv.objdetect.ArucoDetector(dictionary)
    val corners = mutableListOf<Mat>()
    try {
        Mat().scoped { ids ->
            detector.detectMarkers(image, corners, ids)
            if (ids.rows() != 4 || corners.size != 4) return null
            val labels = IntArray(4)
            ids.get(0, 0, labels)
            if (labels.toSet() != setOf(0,1,2,3)) return null
            val ordered = List(4) { id ->
                val xy = FloatArray(8)
                corners[labels.indexOf(id)].get(0, 0, xy)
                XY((0..3).sumOf { xy[it*2].toDouble() } / 4,
                    (0..3).sumOf { xy[it*2+1].toDouble() } / 4)
            }
            ordered.takeIf { strokeSize(frame, it) != null }
        }
    } finally {
        detector.clear()
        corners.forEach { it.release() }
    }
}

