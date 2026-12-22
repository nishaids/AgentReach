package dev.agentreach

import android.hardware.camera2.CaptureRequest
import android.os.SystemClock
import android.util.Size
import androidx.camera.camera2.interop.*
import androidx.camera.core.*
import androidx.camera.core.resolutionselector.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import kotlinx.coroutines.delay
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
    val onFrames: (List<Gray>, Long) -> Unit,
    val onFailure: () -> Unit
) : ImageAnalysis.Analyzer {
    private val requested = AtomicBoolean(false)
    private var started = 0L

    fun start() {
        started = SystemClock.elapsedRealtime()
        requested.set(true)
    }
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
            if (y.pixelStride != 1 || w < 1 || h < 1 || w.toLong()*h > 8_500_000) return onFailure()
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
                    onFrames(burst.toList(), SystemClock.elapsedRealtime() - started)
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
    var whiteBalance by remember { mutableStateOf(false) }
    var features by remember { mutableStateOf<CameraFeatures?>(null) }
    var lockPending by remember { mutableStateOf(false) }
    var control by remember { mutableStateOf<Camera2CameraControl?>(null) }
    val main = remember { ContextCompat.getMainExecutor(context) }
    val active = remember(owner) { AtomicBoolean(true) }
    val sampler = remember(owner) {
        Sampler(
            { main.execute { if(active.get()) moving = it } },
            { frames, elapsed ->
                main.execute {
                    if (active.get() && !failed) send(UiEvent.Burst(frames, lock, whiteBalance, elapsed))
                }
            },
            { main.execute { if(active.get()) failed = true } }
        )
    }
    LaunchedEffect(recording, lockPending, moving == null) {
        if (recording || lockPending || moving == null) {
            delay(if (recording || lockPending) 5000 else 15000)
            failed = true
        }
    }
    if (failed) {
        Text(stringResource(R.string.no_camera))
        return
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
                val caps = runCatching { cameraFeatures(Camera2CameraInfo.from(camera.cameraInfo)) }.getOrNull()
                features = caps
                if (caps?.exposureLock == true || caps?.whiteBalanceLock == true) {
                    control = runCatching { Camera2CameraControl.from(camera.cameraControl) }.getOrNull()
                }
            } catch (_: Exception) { failed = true }
        },main)
        onDispose {
            active.set(false)
            release?.invoke()
            thread.shutdown()
        }
    }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth > maxHeight
        Box(Modifier.align(androidx.compose.ui.Alignment.TopStart)
            .fillMaxWidth(if (wide) .55f else 1f)
            .fillMaxHeight(if (wide) 1f else .40f)) {
            AndroidView(factory={preview}, modifier=Modifier.fillMaxSize())
            Canvas(Modifier.fillMaxSize()) {
                drawRect(Color(0xFF56DCC2), Offset(size.width*.05f,size.height*.16f),
                    Size(size.width*.90f,size.height*.68f),style=Stroke(2.dp.toPx()))
            }
        }
        Column(
            Modifier.align(androidx.compose.ui.Alignment.BottomEnd)
                .fillMaxWidth(if (wide) .45f else 1f)
                .fillMaxHeight(if (wide) 1f else .60f)
                .verticalScroll(rememberScrollState()).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Text(stringResource(when(moving) {
                null -> R.string.wait_camera
                true -> R.string.moving
                false -> R.string.steady
            }))
            Button(onClick = { recording = true; sampler.start() },
                enabled = moving == false && !recording && !lockPending, modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(if (recording) R.string.busy else R.string.capture))
            }
            val ctrl = control
            val capabilities = features
            if (ctrl != null && capabilities != null) {
                fun requestLocks(ae: Boolean, awb: Boolean) {
                    lockPending = true
                    try {
                        val requests = CaptureRequestOptions.Builder()
                        if (capabilities.exposureLock)
                            requests.setCaptureRequestOption(CaptureRequest.CONTROL_AE_LOCK, ae)
                        if (capabilities.whiteBalanceLock)
                            requests.setCaptureRequestOption(CaptureRequest.CONTROL_AWB_LOCK, awb)
                        val future = ctrl.setCaptureRequestOptions(requests.build())
                        future.addListener({
                            if (active.get()) {
                                lockPending = false
                                runCatching { future.get() }.onSuccess {
                                    lock = ae
                                    whiteBalance = awb
                                    moving = null
                                }.onFailure { failed = true }
                            }
                        }, main)
                    } catch (_: Exception) {
                        failed = true
                    }
                }
                if (capabilities.exposureLock)
                    LockSwitch(R.string.lock, lock, !recording && !lockPending) { requestLocks(it, whiteBalance) }
                if (capabilities.whiteBalanceLock)
                    LockSwitch(R.string.awb_lock, whiteBalance, !recording && !lockPending) { requestLocks(lock, it) }
            } else if (moving != null) Text(stringResource(R.string.auto_controls))
            if (capabilities?.hdr == true) Text(stringResource(R.string.hdr_unknown))
            Text(stringResource(R.string.guide))
        }
    }
}

@Composable
private fun LockSwitch(label: Int, checked: Boolean, enabled: Boolean, request: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(
            value = checked, role = Role.Switch, enabled = enabled, onValueChange = request
        ),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically
    ) {
        Switch(checked = checked, enabled = enabled, onCheckedChange = null)
        Text(stringResource(label), Modifier.padding(start = 12.dp))
    }
}
