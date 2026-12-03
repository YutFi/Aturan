package app.aturan.autotrack.work

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.aturan.autotrack.app
import app.aturan.autotrack.data.SyncOutcome
import java.util.concurrent.TimeUnit

/** Sends queued payments. Runs only with a network connection and retries with backoff. */
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = when (applicationContext.app.repository.syncPending()) {
        SyncOutcome.DONE, SyncOutcome.SIGNED_OUT -> Result.success()
        SyncOutcome.RETRY -> if (runAttemptCount < 12) Result.retry() else Result.failure()
    }
}

/** Tells Aturan the phone's monitoring state, then sends anything still queued. */
class HeartbeatWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val repo = applicationContext.app.repository
        if (repo.session.load() == null) return Result.success()
        repo.heartbeat()
        if (repo.syncPending() == SyncOutcome.RETRY) Work.syncSoon(applicationContext)
        return Result.success()
    }
}

object Work {
    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun syncSoon(context: Context) {
        val request = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(online)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("aturan-sync", ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }

    fun heartbeatSoon(context: Context) {
        val request = OneTimeWorkRequestBuilder<HeartbeatWorker>().setConstraints(online).build()
        WorkManager.getInstance(context).enqueueUniqueWork("aturan-heartbeat", ExistingWorkPolicy.REPLACE, request)
    }

    /** Every 15 minutes (Android's minimum); Android may run it later to save battery. */
    fun schedulePeriodic(context: Context) {
        val request = PeriodicWorkRequestBuilder<HeartbeatWorker>(15, TimeUnit.MINUTES).setConstraints(online).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("aturan-periodic", ExistingPeriodicWorkPolicy.KEEP, request)
    }
}
