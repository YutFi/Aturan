package app.aturan.autotrack.ui

import android.app.Application
import android.content.Context
import android.os.PowerManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.aturan.autotrack.app
import app.aturan.autotrack.data.CapturedTransaction
import app.aturan.autotrack.data.PaymentSource
import app.aturan.autotrack.data.SignInResult
import app.aturan.autotrack.data.Status
import app.aturan.autotrack.data.StatusCount
import app.aturan.autotrack.work.Work
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class UiState(
    val signedIn: Boolean = false,
    val email: String? = null,
    val signedOutReason: String? = null,
    val disclosureAccepted: Boolean = false,
    val accessGranted: Boolean = false,
    val listenerConnected: Boolean = false,
    val monitoringEnabled: Boolean = true,
    val includeSms: Boolean = false,
    val batteryUnrestricted: Boolean = false,
    val detected: Int = 0,
    val synced: Int = 0,
    val hidden: Int = 0,
    val pending: Int = 0,
    val review: Int = 0,
    val failed: Int = 0,
    val lastSyncAt: Long = 0,
    val connection: String = "",
    val connectionCheckedAt: Long = 0,
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    private val repo = application.app.repository
    private val tick = MutableStateFlow(0) // bumped on resume so permission state is re-read

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()
    private val _signInError = MutableStateFlow<String?>(null)
    val signInError: StateFlow<String?> = _signInError.asStateFlow()

    val recent: StateFlow<List<CapturedTransaction>> =
        repo.db.captured().observeRecent().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val sources: StateFlow<List<PaymentSource>> =
        repo.db.sources().observeAll().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val state: StateFlow<UiState> = combine(repo.settings.version, tick, repo.db.captured().observeCounts()) { _, _, counts ->
        build(counts)
    }.stateIn(viewModelScope, SharingStarted.Eagerly, build(emptyList()))

    private fun build(counts: List<StatusCount>): UiState {
        val s = repo.settings
        val session = repo.session.load()
        val byStatus = counts.associate { it.status to it.n }
        val power = getApplication<Application>().getSystemService(Context.POWER_SERVICE) as PowerManager
        val granted = repo.notificationAccessGranted()
        return UiState(
            signedIn = session != null,
            email = session?.email,
            signedOutReason = s.signedOutReason,
            disclosureAccepted = s.disclosureAccepted,
            accessGranted = granted,
            listenerConnected = granted && s.listenerConnected,
            monitoringEnabled = s.monitoringEnabled,
            includeSms = s.includeSmsAlerts,
            batteryUnrestricted = power.isIgnoringBatteryOptimizations(getApplication<Application>().packageName),
            detected = s.detectedCount,
            synced = s.syncedCount,
            hidden = s.hiddenCount,
            pending = byStatus[Status.PENDING] ?: 0,
            review = byStatus[Status.NEEDS_REVIEW] ?: 0,
            failed = byStatus[Status.FAILED] ?: 0,
            lastSyncAt = s.lastSyncAt,
            connection = s.connectionState,
            connectionCheckedAt = s.connectionCheckedAt,
        )
    }

    /** Called when the app comes to the front, e.g. back from the Notification Access screen. */
    fun refresh() {
        tick.value += 1
        if (repo.session.load() != null) {
            viewModelScope.launch {
                repo.heartbeat()
                repo.syncPending()
                repo.verifyRecent()
                tick.value += 1
            }
        }
    }

    fun signIn(email: String, password: String) {
        if (email.isBlank() || password.isEmpty()) {
            _signInError.value = "Enter your email and password."
            return
        }
        viewModelScope.launch {
            _busy.value = true
            _signInError.value = null
            when (val r = repo.signIn(email, password)) {
                SignInResult.Success -> {
                    Work.heartbeatSoon(getApplication())
                    Work.syncSoon(getApplication())
                }
                is SignInResult.Failed -> _signInError.value = r.message
            }
            _busy.value = false
            tick.value += 1
        }
    }

    fun acceptDisclosure() { repo.settings.disclosureAccepted = true }

    fun setMonitoring(enabled: Boolean) {
        repo.settings.monitoringEnabled = enabled
        Work.heartbeatSoon(getApplication())
    }

    fun setIncludeSms(enabled: Boolean) { repo.settings.includeSmsAlerts = enabled }

    fun syncNow() {
        viewModelScope.launch {
            _busy.value = true
            repo.syncPending()
            repo.heartbeat()
            _busy.value = false
            tick.value += 1
        }
    }

    fun setMuted(source: PaymentSource, muted: Boolean) {
        viewModelScope.launch { repo.db.sources().upsert(source.copy(muted = muted)) }
    }

    fun correct(id: Long, amount: String, currency: String, merchant: String, entryType: String) {
        viewModelScope.launch {
            repo.submitCorrection(id, amount, currency, merchant, entryType)
            Work.syncSoon(getApplication())
        }
    }

    fun retry(id: Long) {
        viewModelScope.launch { repo.retry(id); Work.syncSoon(getApplication()) }
    }

    fun dismiss(id: Long) {
        viewModelScope.launch { repo.dismiss(id) }
    }

    fun disconnect() {
        viewModelScope.launch {
            _busy.value = true
            repo.disconnect()
            _busy.value = false
            tick.value += 1
        }
    }
}
