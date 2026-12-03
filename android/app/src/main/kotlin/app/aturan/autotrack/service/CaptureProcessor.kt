package app.aturan.autotrack.service

import android.content.Context
import app.aturan.autotrack.core.NotificationKeys
import app.aturan.autotrack.core.TransactionDetector
import app.aturan.autotrack.core.Verdict
import app.aturan.autotrack.data.CapturedTransaction
import app.aturan.autotrack.data.PaymentSource
import app.aturan.autotrack.data.Repository
import app.aturan.autotrack.data.Status
import app.aturan.autotrack.security.KeystoreCipher
import app.aturan.autotrack.work.Work

/** What the listener hands over. Lives only in memory. */
class IncomingNotification(
    val packageName: String,
    val appName: String,
    val notificationKey: String,
    val postedAt: Long,
    val title: String?,
    val text: String?,
    val isMessaging: Boolean,
)

/**
 * The privacy gate. Runs off the main thread for every notification:
 * 1. ignore everything while monitoring is paused or signed out;
 * 2. skip chats/SMS unless the person opted in, and apps they muted;
 * 3. drop one-time codes and anything that isn't a payment, in memory, without storing it;
 * 4. queue only payments, with the text encrypted, and ask WorkManager to send them.
 */
class CaptureProcessor(private val context: Context, private val repo: Repository) {
    private val detector = TransactionDetector()

    suspend fun handle(n: IncomingNotification) {
        val settings = repo.settings
        if (!settings.monitoringEnabled || repo.session.load() == null) return
        if (n.isMessaging && !settings.includeSmsAlerts) return

        val body = n.text?.trim().orEmpty()
        if (body.isEmpty()) {
            if (looksHidden(n.title)) settings.increment("hidden")
            return
        }
        if (looksHidden(body)) {
            settings.increment("hidden")
            return
        }
        val title = n.title?.trim().orEmpty()
        val text = (if (title.isNotEmpty() && !body.contains(title, ignoreCase = true)) "$title\n$body" else body).take(2000)

        val source = repo.db.sources().get(n.packageName)
        if (source?.muted == true) return

        val verdict = detector.classify(text)
        if (verdict !is Verdict.Financial) return // dropped: never stored, never sent

        val dao = repo.db.captured()
        val key = NotificationKeys.idempotencyKey(n.packageName, n.notificationKey, text)
        if (dao.countKey(key) > 0) return // the same notification updated or posted again
        val fingerprint = NotificationKeys.contentFingerprint(n.packageName, text)
        val isRepeat = dao.countRecentFingerprint(fingerprint, n.postedAt - 2 * 60 * 1000) > 0

        val d = verdict.detection
        repo.db.sources().upsert(PaymentSource(n.packageName, n.appName, muted = false, lastSeenAt = System.currentTimeMillis()))
        dao.insert(
            CapturedTransaction(
                idempotencyKey = key,
                fingerprint = fingerprint,
                packageName = n.packageName,
                appName = n.appName,
                postedAt = n.postedAt,
                encryptedText = if (isRepeat) null else KeystoreCipher.encrypt(text),
                amount = d.amount,
                currency = d.currency,
                merchant = d.merchant,
                entryType = d.entryType.wire,
                reference = d.reference,
                confidence = d.confidence.name,
                status = if (isRepeat) Status.LOCAL_DUPLICATE else Status.PENDING,
                serverMessage = if (isRepeat) "Same payment notification seen twice within 2 minutes. Sent once." else null,
            ),
        )
        if (!isRepeat) {
            settings.increment("detected")
            Work.syncSoon(context)
        }
    }

    private fun looksHidden(text: String?): Boolean {
        val t = text?.lowercase() ?: return false
        return "content hidden" in t || "sensitive notification" in t || "contents hidden" in t
    }
}
