package com.tala.erp.tala_owner_mobile

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class TalaSyncWorker(
    context: Context,
    params: WorkerParameters
) : Worker(context, params) {

    companion object {
        private const val PERIODIC_WORK_NAME = "tala_periodic_event_sync"
        private const val ONESHOT_WORK_NAME = "tala_oneshot_event_sync"

        fun schedulePeriodic(context: Context) {
            if (!TalaPrefsBridge.hasActiveSession(context) || !TalaPrefsBridge.isBackgroundEnabled(context)) {
                return
            }
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = PeriodicWorkRequestBuilder<TalaSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }

        fun enqueueOneShot(context: Context) {
            if (!TalaPrefsBridge.hasActiveSession(context) || !TalaPrefsBridge.isBackgroundEnabled(context)) {
                return
            }
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<TalaSyncWorker>()
                .setInitialDelay(4, TimeUnit.SECONDS)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                ONESHOT_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                request
            )
        }

        fun cancelAll(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK_NAME)
            WorkManager.getInstance(context).cancelUniqueWork(ONESHOT_WORK_NAME)
        }
    }

    override fun doWork(): Result {
        val ctx = applicationContext
        if (!TalaPrefsBridge.hasActiveSession(ctx) || !TalaPrefsBridge.isBackgroundEnabled(ctx)) {
            return Result.success()
        }

        var outcome = TalaHttpSync.syncMissedRecentEvents(ctx)
        if (outcome is TalaHttpSync.SyncOutcome.NetworkError) {
            if (TalaHttpSync.discoverActiveServer(ctx) != null) {
                outcome = TalaHttpSync.syncMissedRecentEvents(ctx)
            }
        }

        return when (outcome) {
            is TalaHttpSync.SyncOutcome.SessionRevoked -> Result.success()
            is TalaHttpSync.SyncOutcome.NetworkError -> Result.retry()
            else -> Result.success()
        }
    }
}
