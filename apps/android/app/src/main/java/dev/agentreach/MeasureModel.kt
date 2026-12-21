package dev.agentreach

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.*

enum class Screen { MEASURE, HISTORY, LIVE, REVIEW }
data class Form(
    val name: String = "", val session: String = "", val width: String = "",
    val distance: String = "", val offset: String = "0"
) {
    private fun String.num() = replace(',','.').toDoubleOrNull() ?: Double.NaN
    val valid get() = name.isNotBlank() && session.matches(Regex("[0-9A-F]{8}")) &&
        width.num() in 1.0..12.0 && distance.num() in 1.0..60.0 && offset.num() in -12.0..12.0

    fun profile(time: String, capture: Capture?) = Profile(1,name.trim(),UUID.randomUUID().toString(),time,
        false,width.num(),distance.num(),offset.num(),capture)
}

data class UiState(
    val screen: Screen = Screen.MEASURE, val form: Form = Form(),
    val frames: List<Gray> = emptyList(), val detected: Boolean = false,
    val corners: List<XY> = emptyList(), val time: String = "",
    val result: Result? = null, val busy: Boolean = false, val locked: Boolean = false
)
sealed interface UiEvent {
    data class Open(val screen: Screen) : UiEvent
    data class Edit(val form: Form) : UiEvent
    data class Burst(val frames: List<Gray>, val locked: Boolean) : UiEvent
    data class Adjust(val points: List<XY>) : UiEvent
    data object Check : UiEvent
    data object Save : UiEvent
    data class Delete(val id: String?) : UiEvent
}
enum class UiEffect { SAVED, STORAGE_ERROR, UNSUPPORTED }

class MeasureModel(private val history: History, private val device: String) : ViewModel() {
    private val mutable = MutableStateFlow(UiState())
    val state = mutable.asStateFlow()
    private val effects = Channel<UiEffect>(Channel.BUFFERED)
    val notices = effects.receiveAsFlow()
    val records = history.observe().map { items ->
        items.mapNotNull { runCatching { decode(it.json) }.getOrNull() }
    }.catch { effects.send(UiEffect.STORAGE_ERROR) }
        .stateIn(viewModelScope,SharingStarted.WhileSubscribed(5000),emptyList())

    fun send(event: UiEvent) {
        val s = state.value
        if (s.busy) return
        when(event) {
            is UiEvent.Open -> mutable.update { UiState(form=it.form,screen=event.screen) }
            is UiEvent.Edit -> mutable.update { it.copy(form=event.form.copy(
                name=event.form.name.take(80),session=event.form.session.uppercase().take(8))) }
            is UiEvent.Burst -> {
                val time = Instant.now().toString()
                if (s.screen != Screen.LIVE) return
                mutable.update { it.copy(busy=true) }
                viewModelScope.launch {
                    val f = event.frames.first()
                    val available = withContext(Dispatchers.Default) { initializeVision() }
                    if(!available) {
                        mutable.update { UiState(form=s.form) }
                        effects.send(UiEffect.UNSUPPORTED)
                        return@launch
                    }
                    val points = withContext(Dispatchers.Default) { runCatching { markers(f) }.getOrNull() }
                    val fallback = reference.map { XY(it.x/1600*f.width,it.y/900*f.height) }
                    mutable.update { it.copy(screen=Screen.REVIEW,frames=event.frames,
                        time=time,corners=points ?: fallback,detected=points!=null,busy=false,locked=event.locked) }
                }
            }
            is UiEvent.Adjust -> mutable.update { it.copy(corners=event.points,detected=false,result=null) }
            UiEvent.Check -> {
                mutable.update { it.copy(busy=true) }
                viewModelScope.launch {
                    val result = withContext(Dispatchers.Default) {
                        runCatching { measure(s.frames,s.corners,s.form.session) }.getOrElse { Result(Gate.UNSUPPORTED) }
                    }
                    mutable.update { it.copy(result=result,busy=false) }
                }
            }
            UiEvent.Save -> {
                if (!s.form.valid || s.result?.gate != Gate.ACCEPT) return
                val r = s.result.readings
                val notes = "3 frames, Y plane, HDR/gamma unknown, AE lock requested: ${s.locked}. " +
                    "Contrast span ${r.span { it.contrast }}, detail span ${r.span { it.detail }}. " +
                    "Max clipping ${r.maxOf { it.clipping }}. Session checked. Camera and display combined. " +
                    "10-90% edge widths in target px ${r.map { it.edgeWidth }}."
                val capture = Capture("AR1",s.form.session,device.take(100),
                    r.map { it.contrast }.average(),r.map { it.detail }.average(),"valid_with_limitations",notes)
                val p = s.form.profile(s.time,capture)
                store {
                    history.add(Entry(p.revisionId,p.createdAt,p.encode()))
                    mutable.update { UiState(form=s.form,screen=Screen.HISTORY) }
                    effects.send(UiEffect.SAVED)
                }
            }
            is UiEvent.Delete -> store {
                if (event.id == null) history.clear() else history.remove(event.id)
            }
        }
    }
    private fun store(action: suspend () -> Unit) {
        mutable.update { it.copy(busy=true) }
        viewModelScope.launch {
            try { action() }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { effects.send(UiEffect.STORAGE_ERROR) }
            finally { mutable.update { it.copy(busy=false) } }
        }
    }
}

