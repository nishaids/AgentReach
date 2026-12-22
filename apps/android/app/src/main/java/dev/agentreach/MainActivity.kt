package dev.agentreach

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.room.Room

class MainActivity : ComponentActivity() {
    private val model by viewModels<MeasureModel> {
        viewModelFactory {
            initializer {
                MeasureModel(repository(applicationContext), Build.MODEL)
            }
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent {
            val colors = if(isSystemInDarkTheme()) darkColorScheme(
                primary=Color(0xFF56DCC2), onPrimary=Color(0xFF09201A), background=Color(0xFF090B0E),
                surface=Color(0xFF14181D), surfaceVariant=Color(0xFF1A2026),onSurface=Color(0xFFF1F4F6)
            ) else lightColorScheme(primary=Color(0xFF087E70),background=Color(0xFFF7F8FA),
                surface=Color.White,onSurface=Color(0xFF12171D),surfaceVariant=Color(0xFFEFF2F5))
            MaterialTheme(colorScheme=colors) { Instrument(model) }
        }
    }

    companion object {
        private var db: Store? = null
        @Synchronized private fun repository(context: android.content.Context): History {
            val store = db ?: Room.databaseBuilder(context,Store::class.java,"measurements.db")
                .build().also { db=it }
            return store.history()
        }
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
private fun Instrument(model: MeasureModel) {
    val state by model.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val dispatch = model::send
    val capture = state.screen == Screen.LIVE || state.screen == Screen.REVIEW
    val cancel = { dispatch(UiEvent.Open(Screen.MEASURE)) }
    BackHandler(enabled=capture,onBack=cancel)
    LaunchedEffect(model) {
        model.notices.collect {
            val message = when(it) {
                UiEffect.UNSUPPORTED -> R.string.unsupported
                UiEffect.STORAGE_ERROR -> R.string.failed
                UiEffect.SAVED -> R.string.saved
            }
            Toast.makeText(context,message,Toast.LENGTH_LONG).show()
        }
    }
    Surface(Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.background) {
        Column(Modifier.safeDrawingPadding().imePadding().padding(horizontal=20.dp)) {
            Row(Modifier.fillMaxWidth().heightIn(min=60.dp),
                verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                Text(stringResource(R.string.app_name),style=MaterialTheme.typography.titleLarge,
                    modifier=Modifier.weight(1f))
                if(capture) TextButton(onClick=cancel,enabled=!state.busy) { Text(stringResource(R.string.cancel)) }
            }
            if (!capture) PrimaryTabRow(selectedTabIndex=if(state.screen==Screen.MEASURE) 0 else 1) {
                Tab(selected=state.screen==Screen.MEASURE,onClick=cancel,text={Text(stringResource(R.string.measure))})
                Tab(selected=state.screen==Screen.HISTORY,onClick={dispatch(UiEvent.Open(Screen.HISTORY))},
                    text={Text(stringResource(R.string.history))})
            }
            if(state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            key(state.screen) {
                if(state.screen == Screen.HISTORY) {
                    val history by model.records.collectAsStateWithLifecycle()
                    Saved(history,dispatch)
                } else if (state.screen == Screen.LIVE) {
                    CameraView(dispatch)
                } else Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical=16.dp),
                    verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    when(state.screen) {
                        Screen.MEASURE -> Setup(state.form,dispatch)
                        Screen.REVIEW -> Review(state,dispatch)
                        else -> Unit
                    }
                }
            }
        }
    }
}

@Composable
private fun Setup(f: Form, send: (UiEvent)->Unit) {
    val context = LocalContext.current
    var denied by rememberSaveable { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        denied = !it
        if(it) send(UiEvent.Open(Screen.LIVE))
    }
    Text(stringResource(R.string.tagline),style=MaterialTheme.typography.labelMedium,
        color=MaterialTheme.colorScheme.primary,fontFamily=FontFamily.Monospace)
    Text(stringResource(R.string.start),style=MaterialTheme.typography.headlineLarge)
    Text(stringResource(R.string.rationale))
    Field(f.name,R.string.name) { send(UiEvent.Edit(f.copy(name=it))) }
    Field(f.session,R.string.session,KeyboardType.Ascii) { send(UiEvent.Edit(f.copy(session=it))) }
    Field(f.width,R.string.width,KeyboardType.Decimal) { send(UiEvent.Edit(f.copy(width=it))) }
    Field(f.distance,R.string.distance,KeyboardType.Decimal) { send(UiEvent.Edit(f.copy(distance=it))) }
    Field(f.offset,R.string.offset) { send(UiEvent.Edit(f.copy(offset=it))) }
    Text(stringResource(R.string.units),style=MaterialTheme.typography.bodySmall)
    Button(onClick={ permission.launch(Manifest.permission.CAMERA) },enabled=f.valid,modifier=Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.open))
    }
    if (denied) {
        Text(stringResource(R.string.denied))
        TextButton(onClick={
            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+context.packageName)))
        }) { Text(stringResource(R.string.settings)) }
    }
}

@Composable
private fun Field(value: String, label: Int, type: KeyboardType = KeyboardType.Text, edit: (String)->Unit) {
    OutlinedTextField(value=value,onValueChange={ edit(it.take(80)) },singleLine=true,
        keyboardOptions=KeyboardOptions(keyboardType=type),modifier=Modifier.fillMaxWidth(),
        label={Text(stringResource(label))})
}


