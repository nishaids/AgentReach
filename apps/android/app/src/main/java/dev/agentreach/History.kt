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
fun Saved(profiles: List<Profile>, send: (UiEvent)->Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingDelete by remember { mutableStateOf<UiEvent.Delete?>(null) }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if(uri != null) scope.launch {
            val payload = selected ?: return@launch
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
    LazyColumn(contentPadding=PaddingValues(vertical=20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        item(key="heading",contentType="label") {
            Text(stringResource(R.string.local),color=MaterialTheme.colorScheme.primary,fontFamily=FontFamily.Monospace)
        }
        item(key="help",contentType="copy") {
            Text(stringResource(if(profiles.isEmpty()) R.string.empty else R.string.how_export))
        }
        items(profiles,key={it.revisionId},contentType={"profile"}) { p ->
            val c = p.capture ?: return@items
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                HorizontalDivider()
                Text(p.name,style=MaterialTheme.typography.headlineSmall)
                Text(p.createdAt,style=MaterialTheme.typography.bodySmall)
                Text(stringResource(R.string.code,c.session),fontFamily=FontFamily.Monospace)
                Text(stringResource(R.string.geometry,p.screenWidthM,p.distanceM,p.offsetM))
                Text(stringResource(R.string.metrics,c.contrast,c.detail),fontFamily=FontFamily.Monospace)
                Text(stringResource(R.string.limited),color=MaterialTheme.colorScheme.primary)
                Text(stringResource(R.string.warning),style=MaterialTheme.typography.bodySmall)
                Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    Button(onClick={ selected=p.encode(); exporter.launch("AR1-"+p.revisionId+".json") }) {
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
                    TextButton(onClick={
                        send(UiEvent.Edit(Form(p.name,c.session,p.screenWidthM.toString(),p.distanceM.toString(),p.offsetM.toString())))
                        send(UiEvent.Open(Screen.MEASURE))
                    }) { Text(stringResource(R.string.repeat)) }
                    TextButton(onClick={pendingDelete=UiEvent.Delete(p.revisionId)}) {
                        Text(stringResource(R.string.delete),color=MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
        if(profiles.isNotEmpty()) item(key="clear",contentType="clear") {
            OutlinedButton(onClick={pendingDelete=UiEvent.Delete(null)}) { Text(stringResource(R.string.clear)) }
        }
    }
}

