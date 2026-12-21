package dev.agentreach

import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.os.SystemClock
import android.util.Size
import androidx.camera.camera2.interop.*
import androidx.camera.core.*
import androidx.camera.core.resolutionselector.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs

private class Sampler(
    val onMove: (Boolean) -> Unit,
    val onFrames: (List<Gray>) -> Unit,
    val onFailure: () -> Unit
) : ImageAnalysis.Analyzer {
    val requested = AtomicBoolean(false)
    private val burst = mutableListOf<Gray>()
    private var lastTime = 0L
    private var lastSample: List<Int>? = null

    override fun analyze(image: ImageProxy) {
        try {
            val t = SystemClock.elapsedRealtime()
            val recording = requested.get()
            if (!recording && t-lastTime < 250) return
            val y = image.planes.first()
            val w = image.width
            val h = image.height
            val data = y.buffer
            val start = data.position()
            if (y.pixelStride != 1 || w*h > 8_500_000) return onFailure()
            if (!recording) {
                val sample = List(24*14) { i ->
                    data.get(start + (i/24*h/14)*y.rowStride + (i%24*w/24)).toInt() and 255
                }
                lastSample?.let { previous ->
                    onMove(previous.zip(sample).sumOf { (a,b) -> abs(a-b) } > sample.size*7)
                }
                lastSample = sample
            } else {
                if (t-lastTime > 500) burst.clear()
                val pixels = ByteArray(w*h)
                for (row in 0 until h) {
                    data.position(start+row*y.rowStride)
                    data.get(pixels,row*w,w)
                }
                burst.add(Gray(w,h,pixels))
                if (burst.size == 3) {
                    requested.set(false)
                    onFrames(burst.toList())
                    burst.clear()
                }
            }
            lastTime = t
        } catch (_: Exception) { onFailure() }
        finally { image.close() }
    }
}

@androidx.annotation.OptIn(ExperimentalCamera2Interop::class)
@Composable
fun CameraView(send: (UiEvent) -> Unit) {
    val owner = LocalLifecycleOwner.current
    val context = LocalContext.current
    val preview = remember { PreviewView(context).apply {
        implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        scaleType = PreviewView.ScaleType.FIT_CENTER
    } }
    var failed by remember { mutableStateOf(false) }
    var moving by remember { mutableStateOf<Boolean?>(null) }
    var recording by remember { mutableStateOf(false) }
    var lock by remember { mutableStateOf(false) }
    var lockPending by remember { mutableStateOf(false) }
    var control by remember { mutableStateOf<Camera2CameraControl?>(null) }
    val main = remember { ContextCompat.getMainExecutor(context) }
    val active = remember { AtomicBoolean(true) }
    val sampler = remember {
        Sampler(
            { main.execute { if(active.get()) moving = it } },
            { main.execute { if(active.get()) send(UiEvent.Burst(it,lock)) } },
            { main.execute { if(active.get()) failed = true } }
        )
    }
    DisposableEffect(owner) {
        val thread = Executors.newSingleThreadExecutor()
        val future = ProcessCameraProvider.getInstance(context)
        var release: (() -> Unit)? = null
        future.addListener({
            if (active.get()) try {
                val provider = future.get()
                val view = Preview.Builder().build().also { it.surfaceProvider = preview.surfaceProvider }
                val analysis = ImageAnalysis.Builder()
                    .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(
                        ResolutionStrategy(Size(1920,1080),ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
                    ).build())
                    .setOutputImageRotationEnabled(true)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                analysis.setAnalyzer(thread,sampler)
                release = { analysis.clearAnalyzer(); provider.unbind(view,analysis) }
                val camera = provider.bindToLifecycle(owner,CameraSelector.DEFAULT_BACK_CAMERA,view,analysis)
                val info = Camera2CameraInfo.from(camera.cameraInfo)
                if(cameraFeatures(info).exposureLock)
                    control = Camera2CameraControl.from(camera.cameraControl)
            } catch (_: Exception) { failed = true }
        },main)
        onDispose {
            active.set(false)
            release?.invoke()
            thread.shutdown()
        }
    }
    if (failed) {
        Text(stringResource(R.string.no_camera))
        return
    }
    Box(Modifier.fillMaxWidth().heightIn(max=440.dp).aspectRatio(4f/3)) {
        AndroidView(factory={preview}, modifier=Modifier.fillMaxSize())
        Canvas(Modifier.fillMaxSize()) {
            drawRect(Color(0xFF56DCC2), Offset(size.width*.05f,size.height*.16f),
                Size(size.width*.90f,size.height*.68f),style=Stroke(2.dp.toPx()))
        }
    }
    Text(stringResource(when(moving) {
        null -> R.string.wait_camera
        true -> R.string.moving
        false -> R.string.steady
    }))
    control?.let { ctrl ->
        Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
            Switch(checked=lock,enabled=!recording && !lockPending,onCheckedChange={ desired ->
                lockPending=true
                val future = ctrl.setCaptureRequestOptions(CaptureRequestOptions.Builder()
                    .setCaptureRequestOption(CaptureRequest.CONTROL_AE_LOCK,desired).build())
                future.addListener({
                    lockPending=false
                    runCatching { future.get() }.onSuccess { lock=desired }.onFailure { control=null }
                },main)
            })
            Text(stringResource(R.string.lock),Modifier.padding(start=12.dp))
        }
    }
    Button(onClick={ recording=true; sampler.requested.set(true) },
        enabled=moving!=null && !recording && !lockPending, modifier=Modifier.fillMaxWidth()) {
        Text(stringResource(if(recording) R.string.busy else R.string.capture))
    }
    Text(stringResource(R.string.guide))
}
