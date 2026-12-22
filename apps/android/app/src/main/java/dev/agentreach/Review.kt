package dev.agentreach

import android.graphics.Bitmap
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun Review(state: UiState, send: (UiEvent)->Unit) {
    val frame = state.frames.first()
    val image by produceState<ImageBitmap?>(null,frame) {
        value = withContext(Dispatchers.Default) {
            val pixels = IntArray(frame.bytes.size) { i ->
                (frame.bytes[i].toInt() and 255)*0x010101 or 0xff000000.toInt()
            }
            Bitmap.createBitmap(pixels,frame.width,frame.height,Bitmap.Config.ARGB_8888).asImageBitmap()
        }
    }
    Text(stringResource(R.string.align),style=MaterialTheme.typography.headlineMedium)
    Text(stringResource(if(state.detected) R.string.auto else R.string.manual))
    val points by rememberUpdatedState(state.corners)
    Box(Modifier.fillMaxWidth().aspectRatio(frame.width.toFloat()/frame.height)) {
        image?.let { Image(it,stringResource(R.string.image),Modifier.fillMaxSize()) }
        Canvas(Modifier.fillMaxSize().pointerInput(frame,state.busy) {
            if (state.busy) return@pointerInput
            var selected=0
            fun location(p:Offset) = XY(
                (p.x/size.width).coerceIn(0f,1f)*frame.width.toDouble(),
                (p.y/size.height).coerceIn(0f,1f)*frame.height.toDouble()
            )
            detectDragGestures(
                onDragStart={ start -> selected=points.indices.minBy { points[it].dist(location(start)) } }
            ) { change,_ ->
                change.consume()
                send(UiEvent.Adjust(points.toMutableList().apply { set(selected,location(change.position)) }))
            }
        }) {
            val rings = points.map { Offset((it.x/frame.width*size.width).toFloat(),
                (it.y/frame.height*size.height).toFloat()) }
            rings.forEachIndexed { i,xy ->
                drawLine(Color(0xFF087E70),xy,rings[(i+1)%4],1.dp.toPx())
                drawCircle(Color.Black,13.dp.toPx(),xy,style=Stroke(4.dp.toPx()))
                drawCircle(Color(0xFF56DCC2),13.dp.toPx(),xy,style=Stroke(2.dp.toPx()))
                drawCircle(Color(0xFF56DCC2),2.dp.toPx(),xy)
            }
        }
    }
    val result = state.result
    if (result != null) {
        Text(stringResource(when(result.gate) {
            Gate.ACCEPT -> R.string.limited
            Gate.MISALIGNED -> R.string.misaligned
            Gate.INCOMPLETE -> R.string.incomplete
            Gate.SESSION -> R.string.wrong_session
            Gate.PERSPECTIVE -> R.string.perspective
            Gate.CLIPPED -> R.string.clipped
            Gate.UNSTABLE -> R.string.unstable
            Gate.DETAIL -> R.string.detail
            Gate.UNSUPPORTED -> R.string.unsupported
        }),color=if(result.gate==Gate.ACCEPT) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
        if(result.gate==Gate.ACCEPT) {
            val all = result.readings
            Text(stringResource(R.string.metrics,all.map { it.contrast }.average(),all.map { it.detail }.average()),
                fontFamily=FontFamily.Monospace)
            val widths = all.mapNotNull { it.edgeWidth }
            if(widths.size==3) Text(stringResource(R.string.spread,widths.average()),fontFamily=FontFamily.Monospace)
            else Text(stringResource(R.string.edge_unavailable))
            Text(stringResource(R.string.burst_range, all.minOf { it.contrast }, all.maxOf { it.contrast },
                all.minOf { it.detail }, all.maxOf { it.detail }))
            Text(stringResource(R.string.quality_summary, 100 * all.maxOf { it.clipping },
                all.minOf { it.strokePx }, state.acquisitionMs))
            Text(stringResource(R.string.range_limit), style=MaterialTheme.typography.bodySmall)
            Text(stringResource(R.string.warning))
        } else Text(stringResource(R.string.retry))
    }
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
        OutlinedButton(onClick={send(UiEvent.Open(Screen.LIVE))},enabled=!state.busy) {
            Text(stringResource(R.string.retake))
        }
        if(result?.gate==Gate.ACCEPT) Button(onClick={send(UiEvent.Save)},enabled=!state.busy) {
            Text(stringResource(R.string.save))
        } else Button(onClick={send(UiEvent.Check)},enabled=!state.busy) { Text(stringResource(R.string.check)) }
    }
}

