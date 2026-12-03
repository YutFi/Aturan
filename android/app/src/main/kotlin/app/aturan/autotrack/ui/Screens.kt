package app.aturan.autotrack.ui

import android.text.format.DateUtils
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.aturan.autotrack.BuildConfig
import app.aturan.autotrack.data.CapturedTransaction
import app.aturan.autotrack.data.PaymentSource
import app.aturan.autotrack.data.Status

@Composable
fun AppRoot(vm: AppViewModel, openAccessSettings: () -> Unit, openBatterySettings: () -> Unit, openWeb: () -> Unit) {
    val state by vm.state.collectAsStateWithLifecycle()
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        when {
            !state.signedIn -> SignInScreen(vm, state.signedOutReason)
            !state.disclosureAccepted -> DisclosureScreen(onAccept = vm::acceptDisclosure)
            !state.accessGranted -> EnableAccessScreen(openAccessSettings)
            else -> MainTabs(vm, state, openAccessSettings, openBatterySettings, openWeb)
        }
    }
}

// ------------------------------------------------------------------ shared bits

@Composable
private fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(40.dp).clip(CircleShape)
                .background(Brush.linearGradient(listOf(Color(0xFF8B5CF6), Color(0xFFC026D3)))),
            contentAlignment = Alignment.Center,
        ) {
            Text("A", color = Color.White, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.width(12.dp))
        Column {
            Text("Aturan AutoTrack", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (!BuildConfig.SIGNED_RELEASE) {
                Text("Test build ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.labelSmall, color = Warn)
            }
        }
    }
}

@Composable
private fun SectionCard(content: @Composable () -> Unit) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
    }
}

@Composable
private fun Bullet(text: String) {
    Row {
        Text("•  ", color = MaterialTheme.colorScheme.primary)
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

private fun ago(ms: Long): String =
    if (ms <= 0) "Never" else DateUtils.getRelativeTimeSpanString(ms, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS).toString()

// ------------------------------------------------------------------ sign in

@Composable
private fun SignInScreen(vm: AppViewModel, reason: String?) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    val error by vm.signInError.collectAsStateWithLifecycle()
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(32.dp))
        Brand()
        Text("Sign in with your Aturan account", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        Text(
            "Use the same email and password as the Aturan website. Payments this phone detects go straight to your Aturan dashboard.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        reason?.let { Text(it, color = Warn, style = MaterialTheme.typography.bodyMedium) }
        OutlinedTextField(
            value = email, onValueChange = { email = it }, label = { Text("Email") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = password, onValueChange = { password = it }, label = { Text("Password") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth(),
        )
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Button(onClick = { vm.signIn(email, password) }, enabled = !busy, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Sign in")
        }
        Text(
            "No account yet? Create one on aturan.vercel.app first. Aturan AutoTrack doesn't have its own accounts.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

// ------------------------------------------------------------------ disclosure + access

@Composable
private fun DisclosureScreen(onAccept: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Icon(Icons.Filled.Lock, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(40.dp))
        Text("Before you turn this on", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        SectionCard {
            Text("What Notification Access shares", fontWeight = FontWeight.SemiBold)
            Text(
                "Android gives Aturan AutoTrack every notification shown on this phone, from every app, not only banking apps. " +
                    "That can include messages, emails and sign-in codes.",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        SectionCard {
            Text("What Aturan does with them", fontWeight = FontWeight.SemiBold)
            Bullet("Each notification is checked on this phone, in memory.")
            Bullet("Anything that isn't a payment is dropped straight away. It is never saved or sent.")
            Bullet("One-time codes (OTP, TAC) and passwords are always dropped.")
            Bullet("Chat, email and SMS notifications are skipped unless you turn on SMS bank alerts.")
            Bullet("Only payment notifications are sent, over HTTPS, to your own Aturan account. Their text is deleted from this phone once Aturan has saved them.")
            Bullet("You can pause tracking, or turn off Notification Access, at any time.")
        }
        SectionCard {
            Text("What it can't promise", fontWeight = FontWeight.SemiBold)
            Text(
                "Some phones hide notification content or stop background apps to save battery. Aturan can only read what Android shares with it, " +
                    "so check your dashboard now and then.",
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        Button(onClick = onAccept, modifier = Modifier.fillMaxWidth().height(52.dp)) { Text("I understand") }
    }
}

@Composable
private fun EnableAccessScreen(openAccessSettings: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(48.dp))
        Icon(Icons.Filled.Notifications, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(48.dp))
        Text("Enable Automatic Tracking", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
        Text(
            "Allow Aturan to monitor notifications on your device so we can identify supported financial transactions automatically.",
            style = MaterialTheme.typography.bodyLarge,
        )
        SectionCard {
            Text("In the next screen", fontWeight = FontWeight.SemiBold)
            Bullet("Find Aturan AutoTrack in the list and tap it.")
            Bullet("Turn on Allow notification access, then confirm.")
            Bullet("Come back here. Aturan checks it straight away.")
            Text(
                "If Android says this setting is restricted, open Settings › Apps › Aturan AutoTrack, tap ⋮ and choose Allow restricted settings, then try again.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Button(onClick = openAccessSettings, modifier = Modifier.fillMaxWidth().height(52.dp)) { Text("Enable Notification Access") }
    }
}

// ------------------------------------------------------------------ main tabs

@Composable
private fun MainTabs(vm: AppViewModel, state: UiState, openAccessSettings: () -> Unit, openBatterySettings: () -> Unit, openWeb: () -> Unit) {
    var tab by rememberSaveable { mutableStateOf(0) }
    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = tab == 0, onClick = { tab = 0 }, icon = { Icon(Icons.Filled.Home, null) }, label = { Text("Status") })
                NavigationBarItem(
                    selected = tab == 1, onClick = { tab = 1 }, icon = { Icon(Icons.Filled.List, null) },
                    label = { Text(if (state.review > 0) "History (${state.review})" else "History") },
                )
                NavigationBarItem(selected = tab == 2, onClick = { tab = 2 }, icon = { Icon(Icons.Filled.Settings, null) }, label = { Text("Settings") })
            }
        },
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                0 -> Dashboard(vm, state, openAccessSettings, openBatterySettings, openWeb)
                1 -> History(vm)
                else -> SettingsTab(vm, state, openAccessSettings)
            }
        }
    }
}

@Composable
private fun StatusRow(label: String, value: String, ok: Boolean?) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (ok != null) {
            Icon(if (ok) Icons.Filled.CheckCircle else Icons.Filled.Warning, null, tint = if (ok) Good else Warn, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun Dashboard(vm: AppViewModel, s: UiState, openAccessSettings: () -> Unit, openBatterySettings: () -> Unit, openWeb: () -> Unit) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    val tracking = s.monitoringEnabled && s.accessGranted && s.listenerConnected
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Brand()
        Card(
            Modifier.fillMaxWidth(),
            colors = CardDefaults.cardColors(containerColor = if (tracking) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant),
        ) {
            Column(Modifier.padding(20.dp)) {
                Text(
                    when {
                        !s.monitoringEnabled -> "Tracking is paused"
                        !s.listenerConnected -> "Waiting for Android to connect"
                        else -> "Tracking payments"
                    },
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = if (tracking) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    when {
                        !s.monitoringEnabled -> "New notifications are ignored until you resume."
                        !s.listenerConnected -> "Notification Access is on but Android hasn't started the listener yet. Try turning access off and on again."
                        else -> "Payment notifications on this phone are sent to Aturan automatically."
                    },
                    color = if (tracking) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (s.monitoringEnabled) {
                        OutlinedButton(onClick = { vm.setMonitoring(false) }) { Text("Pause", color = if (tracking) Color.White else MaterialTheme.colorScheme.primary) }
                    } else {
                        Button(onClick = { vm.setMonitoring(true) }) { Text("Resume") }
                    }
                    if (!s.listenerConnected) OutlinedButton(onClick = openAccessSettings) { Text("Open settings") }
                }
            }
        }

        SectionCard {
            StatusRow("Account", s.email ?: "-", null)
            StatusRow("Notification Access", if (s.accessGranted) "On" else "Off", s.accessGranted)
            StatusRow("Listener", if (s.listenerConnected) "Connected" else "Not connected", s.listenerConnected)
            StatusRow("Monitoring", if (s.monitoringEnabled) "On" else "Paused", s.monitoringEnabled)
            StatusRow(
                "Connection to Aturan",
                when (s.connection) {
                    "ok" -> "OK"
                    "offline" -> "Offline, will retry"
                    "error" -> "Aturan had a problem"
                    "signed_out" -> "Signed out"
                    else -> "Checking…"
                },
                if (s.connection.isEmpty()) null else s.connection == "ok",
            )
        }

        SectionCard {
            StatusRow("Payments detected", s.detected.toString(), null)
            StatusRow("Saved to Aturan", s.synced.toString(), null)
            StatusRow("Waiting to send", s.pending.toString(), if (s.pending == 0) true else null)
            StatusRow("Need your review", s.review.toString(), if (s.review == 0) true else false)
            if (s.failed > 0) StatusRow("Not accepted", s.failed.toString(), false)
            StatusRow("Last saved", ago(s.lastSyncAt), null)
            if (s.hidden > 0) {
                Text(
                    "${s.hidden} notification(s) had their content hidden by Android, so Aturan couldn't read them.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = vm::syncNow, enabled = !busy) { Text(if (busy) "Sending…" else "Sync now") }
                OutlinedButton(onClick = openWeb) { Text("Open dashboard") }
            }
        }

        if (!s.batteryUnrestricted) {
            SectionCard {
                Text("Keep tracking in the background", fontWeight = FontWeight.SemiBold)
                Text(
                    "Some phones stop background apps to save battery. If payments go missing, find Aturan AutoTrack in the next screen and choose Don't optimise (or Unrestricted).",
                    style = MaterialTheme.typography.bodyMedium,
                )
                OutlinedButton(onClick = openBatterySettings) { Text("Battery settings") }
            }
        }

        Text(
            "Android normally reconnects Aturan after a restart. Tracking stops if you force-stop the app, turn off Notification Access, or your phone limits background apps. Open Aturan AutoTrack to check.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

// ------------------------------------------------------------------ history + review

private fun statusLabel(status: String) = when (status) {
    Status.PENDING -> "Waiting to send"
    Status.SYNCED -> "Saved"
    Status.DUPLICATE -> "Already in Aturan"
    Status.LOCAL_DUPLICATE -> "Duplicate, skipped"
    Status.NEEDS_REVIEW -> "Needs review"
    Status.FAILED -> "Not accepted"
    else -> status
}

@Composable
private fun History(vm: AppViewModel) {
    val items by vm.recent.collectAsStateWithLifecycle()
    var filter by rememberSaveable { mutableStateOf("ALL") }
    var editing by remember { mutableStateOf<CapturedTransaction?>(null) }
    val filters = listOf(
        "ALL" to "All", Status.NEEDS_REVIEW to "Review", Status.PENDING to "Pending",
        Status.SYNCED to "Saved", Status.FAILED to "Failed", "DUP" to "Duplicates",
    )
    val shown = items.filter {
        when (filter) {
            "ALL" -> true
            "DUP" -> it.status == Status.DUPLICATE || it.status == Status.LOCAL_DUPLICATE
            else -> it.status == filter
        }
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(16.dp))
        Text("Detected payments", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(
            "Only payment notifications appear here. Saved ones keep a short summary for 30 days; their text is already deleted from this phone.",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Row(Modifier.padding(vertical = 8.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            filters.forEach { (id, label) -> FilterChip(selected = filter == id, onClick = { filter = id }, label = { Text(label) }) }
        }
        if (shown.isEmpty()) {
            Text("Nothing here yet.", Modifier.padding(top = 24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(shown, key = { it.id }) { item ->
                SectionCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(item.merchant ?: "Unknown", fontWeight = FontWeight.SemiBold)
                            Text(
                                "${item.appName} · ${ago(item.postedAt)}",
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text(
                            listOfNotNull(if (item.entryType == "income") "+" else null, item.currency, item.amount).joinToString(" ").ifEmpty { "?" },
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    Text(statusLabel(item.status), style = MaterialTheme.typography.labelMedium, color = when (item.status) {
                        Status.SYNCED, Status.DUPLICATE -> Good
                        Status.NEEDS_REVIEW, Status.FAILED -> Warn
                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                    })
                    item.serverMessage?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    when (item.status) {
                        Status.NEEDS_REVIEW -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { editing = item }) { Text("Check and save") }
                            TextButton(onClick = { vm.dismiss(item.id) }) { Text("Not a payment") }
                        }
                        Status.FAILED -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (item.encryptedText != null) OutlinedButton(onClick = { vm.retry(item.id) }) { Text("Try again") }
                            TextButton(onClick = { vm.dismiss(item.id) }) { Text("Remove") }
                        }
                    }
                }
            }
        }
    }
    editing?.let { item ->
        ReviewDialog(item, onDismiss = { editing = null }) { amount, currency, merchant, type ->
            vm.correct(item.id, amount, currency, merchant, type)
            editing = null
        }
    }
}

@Composable
private fun ReviewDialog(item: CapturedTransaction, onDismiss: () -> Unit, onSave: (String, String, String, String) -> Unit) {
    var amount by remember { mutableStateOf(item.amount ?: "") }
    var currency by remember { mutableStateOf(item.currency ?: "MYR") }
    var merchant by remember { mutableStateOf(item.merchant ?: "") }
    var type by remember { mutableStateOf(item.entryType) }
    val amountOk = Regex("""^\d{1,10}(\.\d{1,2})?$""").matches(amount.trim()) && (amount.trim().toDoubleOrNull() ?: 0.0) > 0
    val ok = amountOk && merchant.isNotBlank()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Check this payment") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("From ${item.appName}. Fix anything that's wrong, then save.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(amount, { amount = it }, label = { Text("Amount") }, singleLine = true,
                    isError = amount.isNotEmpty() && !amountOk,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("MYR", "SGD", "USD", "IDR").forEach { c -> FilterChip(selected = currency == c, onClick = { currency = c }, label = { Text(c) }) }
                }
                OutlinedTextField(merchant, { merchant = it }, label = { Text("Shop or person") }, singleLine = true)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("expense" to "Spent", "income" to "Received", "topup" to "Top-up").forEach { (id, label) ->
                        FilterChip(selected = type == id, onClick = { type = id }, label = { Text(label) })
                    }
                }
            }
        },
        confirmButton = { Button(onClick = { onSave(amount.trim(), currency, merchant.trim(), type) }, enabled = ok) { Text("Save to Aturan") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

// ------------------------------------------------------------------ settings

@Composable
private fun SettingsTab(vm: AppViewModel, s: UiState, openAccessSettings: () -> Unit) {
    val sources by vm.sources.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    var confirm by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Settings", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        SectionCard {
            ToggleRow("Track payments", "Turn off to stop reading new notifications right away.", s.monitoringEnabled, vm::setMonitoring)
            HorizontalDivider()
            ToggleRow(
                "Include SMS bank alerts",
                "Off by default. When on, SMS and chat notifications are also checked for payments. Anything that isn't a payment is still dropped.",
                s.includeSms, vm::setIncludeSms,
            )
            HorizontalDivider()
            TextButton(onClick = openAccessSettings) { Text("Notification Access settings") }
        }
        SectionCard {
            Text("Payment apps", fontWeight = FontWeight.SemiBold)
            Text(
                "Apps appear here after Aturan detects a payment from them. Turn one off to ignore it.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (sources.isEmpty()) Text("None yet.", style = MaterialTheme.typography.bodyMedium)
            sources.forEach { src: PaymentSource ->
                ToggleRow(src.appName, src.packageName, !src.muted) { on -> vm.setMuted(src, !on) }
            }
        }
        SectionCard {
            Text("Account", fontWeight = FontWeight.SemiBold)
            Text("Signed in as ${s.email ?: "-"}", style = MaterialTheme.typography.bodyMedium)
            OutlinedButton(onClick = { confirm = true }, enabled = !busy) { Text("Disconnect and sign out") }
        }
        Text(
            "Aturan AutoTrack ${BuildConfig.VERSION_NAME}${if (BuildConfig.SIGNED_RELEASE) "" else " (test build)"}",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Disconnect this phone?") },
            text = {
                Text(
                    (if (s.pending + s.review > 0) "${s.pending + s.review} payment(s) haven't reached Aturan yet and will be deleted from this phone. Tap Sync now first if you want to keep them. " else "") +
                        "Payments already saved stay in your Aturan account. Everything Aturan AutoTrack stored on this phone is deleted.",
                )
            },
            confirmButton = { Button(onClick = { confirm = false; vm.disconnect() }) { Text("Disconnect") } },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun ToggleRow(title: String, subtitle: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(end = 12.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
