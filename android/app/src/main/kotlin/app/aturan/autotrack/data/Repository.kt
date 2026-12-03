package app.aturan.autotrack.data

import android.content.Context
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import app.aturan.autotrack.BuildConfig
import app.aturan.autotrack.net.AturanApi
import app.aturan.autotrack.net.HttpResult
import app.aturan.autotrack.security.KeystoreCipher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

sealed interface SignInResult {
    data object Success : SignInResult
    data class Failed(val message: String) : SignInResult
}

enum class SyncOutcome { DONE, RETRY, SIGNED_OUT }

/** Everything the app does with Aturan: sign-in, token refresh, uploads, heartbeats, disconnect. */
class Repository(
    private val context: Context,
    val db: AppDatabase,
    val session: SessionStore,
    val settings: AppSettings,
    private val api: AturanApi = AturanApi(),
) {
    private val refreshLock = Mutex()
    private val syncLock = Mutex()

    // ---------------------------------------------------------------- sign-in

    suspend fun signIn(email: String, password: String): SignInResult {
        val body = JSONObject()
            .put("email", email.trim())
            .put("password", password)
            .put(
                "device",
                JSONObject()
                    .put("install_id", session.installId)
                    .put("device_name", "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(60))
                    .put("os_version", "Android ${Build.VERSION.RELEASE}".take(20))
                    .put("app_version", BuildConfig.VERSION_NAME),
            )
        return when (val r = api.request("POST", "/api/android/auth/login", body)) {
            is HttpResult.Ok -> {
                val account = r.body.optJSONObject("account")
                val newEmail = account?.optString("email")?.ifEmpty { null } ?: email.trim()
                // A different account on this phone starts with an empty queue.
                if (session.lastEmail != null && !session.lastEmail.equals(newEmail, ignoreCase = true)) {
                    db.captured().clear()
                    db.sources().clear()
                    settings.detectedCount = 0
                    settings.syncedCount = 0
                }
                session.save(
                    Session(
                        accessToken = r.body.getString("access_token"),
                        refreshToken = r.body.getString("refresh_token"),
                        expiresAtEpochSeconds = r.body.optLong("expires_at", 0),
                        deviceId = r.body.getString("device_id"),
                        email = newEmail,
                        displayName = account?.optString("display_name")?.takeIf { it.isNotBlank() && it != "null" },
                    ),
                )
                settings.signedOutReason = null
                settings.connectionState = "ok"
                SignInResult.Success
            }
            is HttpResult.Error -> SignInResult.Failed(r.message)
            HttpResult.Offline -> SignInResult.Failed("Can't reach Aturan. Check your internet connection and try again.")
        }
    }

    /** Refreshes the access token when it is about to expire. Returns null when signed out. */
    private suspend fun freshSession(force: Boolean = false): Session? {
        refreshLock.withLock {
        val current = session.load() ?: return null
        val now = System.currentTimeMillis() / 1000
        if (!force && current.expiresAtEpochSeconds - now > 90) return current
        val body = JSONObject().put("refresh_token", current.refreshToken).put("device_id", current.deviceId)
        return when (val r = api.request("POST", "/api/android/auth/refresh", body)) {
            is HttpResult.Ok -> {
                val updated = current.copy(
                    accessToken = r.body.getString("access_token"),
                    refreshToken = r.body.getString("refresh_token"),
                    expiresAtEpochSeconds = r.body.optLong("expires_at", 0),
                )
                session.save(updated)
                updated
            }
            is HttpResult.Error -> {
                if (r.code == 401) {
                    signOutLocally(
                        if (r.status == "device_disconnected") "This phone was disconnected from Aturan. Sign in again."
                        else "Your session ended. Sign in again to keep tracking.",
                        wipeQueue = false,
                    )
                    null
                } else {
                    current // server trouble: try with the old token, the call will retry later
                }
            }
            HttpResult.Offline -> current
        }
        }
    }

    /** Calls an authenticated endpoint, refreshing the token once if it has expired. */
    private suspend fun authed(method: String, path: String, body: JSONObject? = null): HttpResult? {
        var s = freshSession() ?: return null
        var r = api.request(method, path, body, s.accessToken, s.deviceId)
        if (r is HttpResult.Error && r.code == 401 && r.status != "device_disconnected") {
            s = freshSession(force = true) ?: return null
            r = api.request(method, path, body, s.accessToken, s.deviceId)
        }
        if (r is HttpResult.Error && r.code == 401) {
            signOutLocally(
                if (r.status == "device_disconnected") "This phone was disconnected from Aturan. Sign in again."
                else "Your session ended. Sign in again to keep tracking.",
                wipeQueue = false,
            )
            return null
        }
        return r
    }

    private fun signOutLocally(reason: String, wipeQueue: Boolean) {
        session.clear()
        settings.signedOutReason = reason
        settings.connectionState = "signed_out"
        if (wipeQueue) settings.resetForDisconnect()
    }

    /**
     * Disconnects this phone from Aturan and deletes everything Aturan AutoTrack stored on it,
     * including payments not yet sent. Payments already saved stay in the Aturan account.
     */
    suspend fun disconnect(): Boolean {
        val reached = session.load()?.let { authed("POST", "/api/android/device/disconnect") is HttpResult.Ok } ?: false
        session.clear()
        db.captured().clear()
        db.sources().clear()
        settings.resetForDisconnect()
        settings.signedOutReason = if (reached) null else "Signed out on this phone. Aturan couldn't be reached to disconnect it; it will stop working when its sign-in expires."
        return reached
    }

    // ---------------------------------------------------------------- status

    fun notificationAccessGranted(): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

    suspend fun heartbeat(): Boolean {
        if (session.load() == null) return false
        val body = JSONObject()
            .put("notification_access", notificationAccessGranted())
            .put("listener_connected", settings.listenerConnected && notificationAccessGranted())
            .put("monitoring_enabled", settings.monitoringEnabled)
            .put("pending_count", db.captured().pendingCount())
            .put("app_version", BuildConfig.VERSION_NAME)
        return when (val r = authed("POST", "/api/android/device", body)) {
            null -> false
            is HttpResult.Ok -> { settings.connectionState = "ok"; true }
            is HttpResult.Error -> { settings.connectionState = "error"; false }
            HttpResult.Offline -> { settings.connectionState = "offline"; false }
        }
    }

    // ---------------------------------------------------------------- sync

    private fun iso(epochMs: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(epochMs))

    /** Sends queued payments in batches of 25. Safe to call often: every item has an idempotency key. */
    suspend fun syncPending(): SyncOutcome {
        syncLock.withLock {
        val dao = db.captured()
        val now = System.currentTimeMillis()
        dao.purge(syncedBefore = now - 30L * 24 * 3600 * 1000, failedBefore = now - 7L * 24 * 3600 * 1000)
        if (session.load() == null) return SyncOutcome.SIGNED_OUT

        repeat(20) { // at most 500 items per run
            val batch = dao.pending(25)
            if (batch.isEmpty()) return SyncOutcome.DONE
            val items = JSONArray()
            val sent = mutableListOf<CapturedTransaction>()
            for (item in batch) {
                val text = item.encryptedText?.let { KeystoreCipher.decrypt(it) }
                if (text.isNullOrBlank()) {
                    dao.update(item.copy(status = Status.FAILED, serverMessage = "The text couldn't be read on this phone.", updatedAt = now))
                    continue
                }
                val obj = JSONObject()
                    .put("idempotency_key", item.idempotencyKey)
                    .put("raw_text", text.take(2000))
                    .put("app_package", item.packageName)
                    .put("app_name", item.appName.take(80))
                    .put("posted_at", iso(item.postedAt))
                if (item.corrected && item.amount != null && item.currency != null && item.merchant != null) {
                    obj.put(
                        "correction",
                        JSONObject().put("amount", item.amount).put("currency", item.currency)
                            .put("merchant", item.merchant).put("entry_type", item.entryType),
                    )
                }
                items.put(obj)
                sent += item
            }
            if (sent.isEmpty()) return@repeat

            val r = authed("POST", "/api/android/transactions", JSONObject().put("items", items))
                ?: return SyncOutcome.SIGNED_OUT
            when (r) {
                HttpResult.Offline -> {
                    settings.connectionState = "offline"
                    sent.forEach { dao.update(it.copy(attempts = it.attempts + 1, updatedAt = System.currentTimeMillis())) }
                    return SyncOutcome.RETRY
                }
                is HttpResult.Error -> {
                    settings.connectionState = "error"
                    if (r.code == 400 || r.code == 413) {
                        // The server will never take this batch as it is. Mark it so it doesn't block the queue.
                        sent.forEach { dao.update(it.copy(status = Status.FAILED, serverMessage = r.message, updatedAt = System.currentTimeMillis())) }
                        return@repeat
                    }
                    sent.forEach { dao.update(it.copy(attempts = it.attempts + 1, updatedAt = System.currentTimeMillis())) }
                    return SyncOutcome.RETRY
                }
                is HttpResult.Ok -> {
                    settings.connectionState = "ok"
                    applyResults(sent, r.body.optJSONArray("results") ?: JSONArray())
                }
            }
        }
        return SyncOutcome.DONE
        }
    }

    private suspend fun applyResults(sent: List<CapturedTransaction>, results: JSONArray) {
        val dao = db.captured()
        val byKey = sent.associateBy { it.idempotencyKey }
        val now = System.currentTimeMillis()
        for (i in 0 until results.length()) {
            val res = results.getJSONObject(i)
            val item = byKey[res.optString("idempotency_key")] ?: continue
            val message = res.optString("message").ifEmpty { null }
            when (res.optString("status")) {
                "created", "duplicate" -> {
                    val created = res.optString("status") == "created"
                    if (created && !res.optBoolean("replayed")) settings.increment("synced")
                    settings.lastSyncAt = now
                    // Aturan has it now, so the text is wiped from the phone. Only the summary stays.
                    dao.update(
                        item.copy(
                            status = if (created) Status.SYNCED else Status.DUPLICATE,
                            encryptedText = null,
                            expenseId = res.optString("expense_id").ifEmpty { null },
                            serverMessage = message,
                            updatedAt = now,
                        ),
                    )
                }
                "needs_review" -> {
                    val s = res.optJSONObject("suggestion")
                    fun pick(key: String, fallback: String?) = s?.optString(key)?.takeIf { it.isNotBlank() && it != "null" } ?: fallback
                    dao.update(
                        item.copy(
                            status = Status.NEEDS_REVIEW,
                            amount = pick("amount", item.amount),
                            currency = pick("currency", item.currency),
                            merchant = pick("merchant", item.merchant),
                            entryType = pick("entry_type", item.entryType) ?: item.entryType,
                            corrected = false,
                            serverMessage = message,
                            updatedAt = now,
                        ),
                    )
                }
                // Not a payment after all, or looked like a code: nothing is kept.
                "ignored", "rejected_sensitive", "invalid" -> dao.delete(item.id)
                else -> dao.update(item.copy(status = Status.FAILED, serverMessage = message, updatedAt = now))
            }
        }
    }

    /** Saves the person's corrections and queues the item again. */
    suspend fun submitCorrection(id: Long, amount: String, currency: String, merchant: String, entryType: String) {
        val dao = db.captured()
        val item = dao.get(id) ?: return
        dao.update(
            item.copy(
                amount = amount, currency = currency, merchant = merchant.trim(), entryType = entryType,
                corrected = true, status = Status.PENDING, serverMessage = null, updatedAt = System.currentTimeMillis(),
            ),
        )
    }

    suspend fun retry(id: Long) {
        val dao = db.captured()
        val item = dao.get(id) ?: return
        if (item.encryptedText != null) dao.update(item.copy(status = Status.PENDING, updatedAt = System.currentTimeMillis()))
    }

    suspend fun dismiss(id: Long) = db.captured().delete(id)

    /** Marks synced items the person has since deleted on the web, so the list doesn't mislead. */
    suspend fun verifyRecent() {
        val ids = db.captured().recentExpenseIds()
        if (ids.isEmpty()) return
        val r = authed("POST", "/api/android/transactions/verify", JSONObject().put("expense_ids", JSONArray(ids)))
        if (r !is HttpResult.Ok) return
        val existing = r.body.optJSONArray("existing") ?: return
        val keep = (0 until existing.length()).map { existing.getString(it) }.toSet()
        // Deleted on the web: drop the local summary too.
        ids.filterNot { it in keep }.forEach { db.captured().deleteByExpenseId(it) }
    }
}
