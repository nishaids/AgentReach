package dev.agentreach

import android.content.Intent
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*

@Composable
fun Saved(history: HistoryState, send: (UiEvent)->Unit) {
    val observations = history.observations
    var baselineId by rememberSaveable { mutableStateOf<String?>(null) }
    var repeatId by rememberSaveable { mutableStateOf<String?>(null) }
    val baseline = observations.find { it.profile.revisionId == baselineId }
    val repeat = observations.find { it.profile.revisionId == repeatId }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingDelete by remember { mutableStateOf<UiEvent.Delete?>(null) }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if(uri != null) scope.launch {
            val payload = observations.find { it.profile.revisionId == selected }?.profile?.encode()
            selected = null
            if (payload == null) {
                Toast.makeText(context,R.string.export_failed,Toast.LENGTH_LONG).show()
                return@launch
            }
            val saved = withContext(Dispatchers.IO) {
                runCatching {
                    checkNotNull(context.contentResolver.openOutputStream(uri,"wt")).use { it.write(payload.toByteArray()) }
                }.isSuccess
            }
            Toast.makeText(context,if(saved) R.string.saved else R.string.export_failed,Toast.LENGTH_LONG).show()
            selected = null
        } else selected=null
    }
    pendingDelete?.let { deletion ->
        AlertDialog(onDismissRequest={pendingDelete=null},text={Text(stringResource(R.string.confirm))},
            confirmButton={TextButton(onClick={send(deletion); pendingDelete=null}) {Text(stringResource(R.string.delete))}},
            dismissButton={TextButton(onClick={pendingDelete=null}) {Text(stringResource(R.string.cancel))}})
    }
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    LaunchedEffect(repeatId) {
        if (repeatId != null) listState.scrollToItem(0)
    }
    LazyColumn(state=listState, contentPadding=PaddingValues(vertical=20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        item(key="heading",contentType="label") {
            Text(stringResource(R.string.local),color=MaterialTheme.colorScheme.primary,fontFamily=FontFamily.Monospace)
        }
        item(key="help",contentType="copy") {
            Text(stringResource(if(observations.isEmpty()) R.string.empty else R.string.how_export))
        }
        if (history.unreadable > 0) item(key="unreadable", contentType="notice") {
            Text(stringResource(R.string.unreadable, history.unreadable),color=MaterialTheme.colorScheme.error)
        }
        if (baseline != null) item(key="comparison",contentType="selection") {
            ComparisonPanel(baseline, repeat) {
                baselineId = null
                repeatId = null
            }
        }
        items(observations,key={"capture-"+it.profile.revisionId},contentType={"profile"}) { observation ->
            val p = observation.profile
            val c = p.capture
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                HorizontalDivider()
                Text(p.name,style=MaterialTheme.typography.headlineSmall)
                Text(p.createdAt,style=MaterialTheme.typography.bodySmall)
                if (c != null) Text(stringResource(R.string.code,c.session),fontFamily=FontFamily.Monospace)
                Text(stringResource(R.string.geometry,p.screenWidthM,p.distanceM,p.offsetM))
                if (c != null) {
                    Text(stringResource(R.string.metrics,c.contrast,c.detail),fontFamily=FontFamily.Monospace)
                    Text(stringResource(R.string.limited),color=MaterialTheme.colorScheme.primary)
                    val evidence = observation.burst
                    if (evidence != null) {
                        val readings = evidence.readings
                        Text(stringResource(R.string.burst_range, readings.minOf { it.contrast }, readings.maxOf { it.contrast },
                            readings.minOf { it.detail }, readings.maxOf { it.detail }))
                        Text(stringResource(R.string.quality_summary, 100 * readings.maxOf { it.clipping },
                            readings.minOf { it.strokePx }, evidence.acquisitionMs))
                        Text(stringResource(R.string.range_limit), style=MaterialTheme.typography.bodySmall)
                        OutlinedButton(onClick = {
                            baselineId = p.revisionId
                            repeatId = null
                        }, enabled = baseline != observation) {
                            Text(stringResource(if (baseline == observation) R.string.baseline_selected else R.string.use_baseline))
                        }
                        if (baseline != null && baseline != observation) {
                            Button(onClick = { repeatId = p.revisionId }, enabled = repeat != observation) {
                                Text(stringResource(if (repeat == observation) R.string.repeat_selected else R.string.compare))
                            }
                        }
                    } else Text(stringResource(R.string.legacy))
                    Text(stringResource(R.string.warning),style=MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    Button(onClick={ selected=p.revisionId; exporter.launch("AR1-"+p.revisionId+".json") }) {
                        Text(stringResource(R.string.export))
                    }
                    OutlinedButton(onClick={
                        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                            type="text/plain"
                            putExtra(Intent.EXTRA_TEXT,p.encode())
                        },null))
                    }) { Text(stringResource(R.string.share)) }
                }
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    if (c != null) TextButton(onClick={
                        send(UiEvent.Edit(Form(p.name,c.session,p.screenWidthM.toString(),p.distanceM.toString(),p.offsetM.toString())))
                        send(UiEvent.Open(Screen.MEASURE))
                    }) { Text(stringResource(R.string.repeat)) }
                    TextButton(onClick={pendingDelete=UiEvent.Delete(p.revisionId)}) {
                        Text(stringResource(R.string.delete),color=MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
        if(observations.isNotEmpty() || history.unreadable > 0) item(key="clear",contentType="clear") {
            OutlinedButton(onClick={pendingDelete=UiEvent.Delete(null)}) { Text(stringResource(R.string.clear)) }
        }
    }
}

