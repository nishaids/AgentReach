package dev.agentreach

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

@Composable
fun ComparisonPanel(baseline: Observation, repeat: Observation?, clear: () -> Unit) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(stringResource(R.string.verify), style = MaterialTheme.typography.titleLarge)
            Text(stringResource(R.string.baseline_record, baseline.profile.name, baseline.profile.createdAt))
            if (repeat == null) {
                Text(stringResource(R.string.choose_repeat))
            } else {
                Text(stringResource(R.string.repeat_record, repeat.profile.name, repeat.profile.createdAt))
                key(baseline.profile.revisionId, repeat.profile.revisionId) {
                    CompareReadings(baseline, repeat)
                }
            }
            TextButton(onClick = clear) { Text(stringResource(R.string.reset_pair)) }
        }
    }
}

@Composable
private fun CompareReadings(baseline: Observation, repeat: Observation) {
    var intervention by remember { mutableStateOf("") }
    var confirmed by remember { mutableStateOf(false) }
    val comparison = compareBursts(baseline, repeat, intervention, confirmed)
    val label = when (comparison.status) {
        ComparisonStatus.MISSING_EVIDENCE -> R.string.legacy
        ComparisonStatus.INVALID_ORDER -> R.string.order_mismatch
        ComparisonStatus.DIFFERENT_SETUP -> R.string.setup_mismatch
        ComparisonStatus.UNCONFIRMED -> R.string.confirm_pair
        ComparisonStatus.WITHIN_BAND -> R.string.within_band
        ComparisonStatus.HIGHER_SIGNAL -> R.string.higher_signal
        ComparisonStatus.LOWER_SIGNAL -> R.string.lower_signal
        ComparisonStatus.INCONCLUSIVE -> R.string.inconclusive
    }
    if (comparison.status == ComparisonStatus.UNCONFIRMED || comparison.contrast != null) {
        OutlinedTextField(
            value = intervention,
            onValueChange = { intervention = it.take(200); confirmed = false },
            label = { Text(stringResource(R.string.intervention)) },
            modifier = Modifier.fillMaxWidth()
        )
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(
                value = confirmed, role = Role.Checkbox,
                enabled = intervention.isNotBlank(), onValueChange = { confirmed = it }
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(checked = confirmed, onCheckedChange = null, enabled = intervention.isNotBlank())
            Text(stringResource(R.string.same_conditions), Modifier.padding(start = 10.dp))
        }
    }
    Text(stringResource(label), style = MaterialTheme.typography.titleMedium)
    comparison.contrast?.let { Text(stringResource(R.string.contrast_delta, it.mean, it.low, it.high)) }
    comparison.detail?.let { Text(stringResource(R.string.detail_delta, it.mean, it.low, it.high)) }
    if (comparison.detail != null) Text(stringResource(R.string.delta_limits), style = MaterialTheme.typography.bodySmall)
}
