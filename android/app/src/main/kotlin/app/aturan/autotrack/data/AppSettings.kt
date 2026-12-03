package app.aturan.autotrack.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Small non-secret state: switches, counters and timestamps. No notification content. */
class AppSettings(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("aturan_settings", Context.MODE_PRIVATE)
    private val _version = MutableStateFlow(0)
    /** Changes whenever a setting changes, so screens can refresh. */
    val version: StateFlow<Int> = _version.asStateFlow()

    private val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> _version.value += 1 }
    init { prefs.registerOnSharedPreferenceChangeListener(listener) }

    var disclosureAccepted: Boolean
        get() = prefs.getBoolean("disclosure_accepted", false)
        set(v) = prefs.edit().putBoolean("disclosure_accepted", v).apply()

    /** The person's switch. When false the listener ignores every notification. */
    var monitoringEnabled: Boolean
        get() = prefs.getBoolean("monitoring_enabled", true)
        set(v) = prefs.edit().putBoolean("monitoring_enabled", v).apply()

    /** Off by default: chat and SMS notifications are skipped unless the person opts in for SMS bank alerts. */
    var includeSmsAlerts: Boolean
        get() = prefs.getBoolean("include_sms", false)
        set(v) = prefs.edit().putBoolean("include_sms", v).apply()

    var listenerConnected: Boolean
        get() = prefs.getBoolean("listener_connected", false)
        set(v) = prefs.edit().putBoolean("listener_connected", v).putLong("listener_changed_at", System.currentTimeMillis()).apply()

    val listenerChangedAt: Long get() = prefs.getLong("listener_changed_at", 0)

    var detectedCount: Int
        get() = prefs.getInt("detected_count", 0)
        set(v) = prefs.edit().putInt("detected_count", v).apply()

    var syncedCount: Int
        get() = prefs.getInt("synced_count", 0)
        set(v) = prefs.edit().putInt("synced_count", v).apply()

    var hiddenCount: Int
        get() = prefs.getInt("hidden_count", 0)
        set(v) = prefs.edit().putInt("hidden_count", v).apply()

    var lastSyncAt: Long
        get() = prefs.getLong("last_sync_at", 0)
        set(v) = prefs.edit().putLong("last_sync_at", v).apply()

    /** "ok", "offline", "error", "signed_out" or "" before the first check. */
    var connectionState: String
        get() = prefs.getString("connection_state", "") ?: ""
        set(v) = prefs.edit().putString("connection_state", v).putLong("connection_checked_at", System.currentTimeMillis()).apply()

    val connectionCheckedAt: Long get() = prefs.getLong("connection_checked_at", 0)

    /** Why the app was signed out, shown on the sign-in screen. */
    var signedOutReason: String?
        get() = prefs.getString("signed_out_reason", null)
        set(v) = prefs.edit().putString("signed_out_reason", v).apply()

    @Synchronized
    fun increment(which: String) {
        when (which) {
            "detected" -> detectedCount += 1
            "synced" -> syncedCount += 1
            "hidden" -> hiddenCount += 1
        }
    }

    /** Everything except the install id goes when the person disconnects. */
    fun resetForDisconnect() {
        prefs.edit().clear().apply()
    }
}
