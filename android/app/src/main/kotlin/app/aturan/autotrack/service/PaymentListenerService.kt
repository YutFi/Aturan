package app.aturan.autotrack.service

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import app.aturan.autotrack.app
import app.aturan.autotrack.work.Work
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Android delivers every notification on the phone here once the person turns on Notification
 * Access. Nothing is filtered by app at this level; the CaptureProcessor decides, in memory,
 * what is a payment. Work happens on a background dispatcher so the main thread never blocks.
 */
class PaymentListenerService : NotificationListenerService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onListenerConnected() {
        super.onListenerConnected()
        applicationContext.app.repository.settings.listenerConnected = true
        Work.heartbeatSoon(applicationContext)
    }

    override fun onListenerDisconnected() {
        applicationContext.app.repository.settings.listenerConnected = false
        // Ask Android to bind again (for example after an app update). It only works while access is on.
        try {
            requestRebind(ComponentName(this, PaymentListenerService::class.java))
        } catch (e: Exception) {
            Log.w(TAG, "rebind request failed: ${e.javaClass.simpleName}")
        }
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName == packageName) return
        val n = sbn.notification ?: return
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val extras = n.extras ?: return

        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
        val plain = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.joinToString("\n")
        val text = big ?: plain ?: lines
        val messaging = n.category == Notification.CATEGORY_MESSAGE ||
            n.category == Notification.CATEGORY_EMAIL ||
            n.category == Notification.CATEGORY_CALL ||
            extras.containsKey(Notification.EXTRA_MESSAGES)

        val incoming = IncomingNotification(
            packageName = sbn.packageName,
            appName = appLabel(applicationContext, sbn.packageName),
            notificationKey = sbn.key,
            postedAt = sbn.postTime,
            title = title,
            text = text,
            isMessaging = messaging,
        )
        scope.launch {
            try {
                applicationContext.app.processor.handle(incoming)
            } catch (e: Exception) {
                // Never log notification content.
                Log.w(TAG, "could not process a notification: ${e.javaClass.simpleName}")
            }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "AturanListener"

        fun appLabel(context: Context, pkg: String): String = try {
            val pm = context.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (_: PackageManager.NameNotFoundException) {
            pkg
        }
    }
}
