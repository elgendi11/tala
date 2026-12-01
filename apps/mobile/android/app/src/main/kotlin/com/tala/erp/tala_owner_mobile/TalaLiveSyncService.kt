package com.tala.erp.tala_owner_mobile

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.atomic.AtomicBoolean

class TalaLiveSyncService : Service() {
    companion object {
        private val isRunning = AtomicBoolean(false)

        fun startSafe(context: Context) {
            if (!TalaPrefsBridge.hasActiveSession(context) || !TalaPrefsBridge.isBackgroundEnabled(context)) {
                return
            }
            val intent = Intent(context, TalaLiveSyncService::class.java)
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (_: Exception) {
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, TalaLiveSyncService::class.java)
            context.stopService(intent)
        }
    }

    private val loopActive = AtomicBoolean(false)
    private var workerThread: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val isArabic = TalaPrefsBridge.isArabic(this)
        val initialNotif = TalaNotifier.buildForegroundNotification(
            this,
            connected = false,
            isArabic = isArabic
        )

        val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        } else {
            0
        }
        ServiceCompat.startForeground(this, TalaNotifier.FG_NOTIFICATION_ID, initialNotif, fgsType)

        if (!TalaPrefsBridge.hasActiveSession(this) || !TalaPrefsBridge.isBackgroundEnabled(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        if (loopActive.compareAndSet(false, true)) {
            isRunning.set(true)
            workerThread = Thread({ runEventLoop() }, "TalaLiveSyncLoop").apply {
                isDaemon = true
                start()
            }
        }

        return START_STICKY
    }

    private fun runEventLoop() {
        var backoffMs = 4000L

        while (loopActive.get()) {
            if (!TalaPrefsBridge.hasActiveSession(this) || !TalaPrefsBridge.isBackgroundEnabled(this)) {
                stopSelf()
                break
            }

            // 1. Catch any missed events before opening stream
            val recentOutcome = TalaHttpSync.syncMissedRecentEvents(this)
            if (recentOutcome is TalaHttpSync.SyncOutcome.SessionRevoked) {
                stopSelf()
                break
            }

            // 2. If unreachable, try auto-discovering active Mac IP on LAN
            if (recentOutcome is TalaHttpSync.SyncOutcome.NetworkError) {
                TalaHttpSync.discoverActiveServer(this)
            }

            // 3. Connect to real-time SSE stream
            val streamOutcome = TalaHttpSync.streamEventsOnce(
                context = this,
                shouldContinue = { loopActive.get() },
                onConnected = { ok ->
                    TalaNotifier.updateForegroundStatus(
                        this,
                        connected = ok,
                        isArabic = TalaPrefsBridge.isArabic(this)
                    )
                    if (ok) backoffMs = 4000L
                }
            )

            if (!loopActive.get()) break

            when (streamOutcome) {
                is TalaHttpSync.SyncOutcome.SessionRevoked -> {
                    stopSelf()
                    break
                }
                is TalaHttpSync.SyncOutcome.Unauthorized -> {
                    // Token was refreshed cleanly; reconnect immediately
                    continue
                }
                is TalaHttpSync.SyncOutcome.Ok -> {
                    // Stream ended cleanly; brief pause before reconnect
                    backoffMs = 3000L
                }
                is TalaHttpSync.SyncOutcome.NetworkError -> {
                    TalaHttpSync.discoverActiveServer(this)
                    backoffMs = (backoffMs * 2).coerceAtMost(25000L)
                }
            }

            try {
                Thread.sleep(backoffMs)
            } catch (_: InterruptedException) {
                break
            }
        }

        isRunning.set(false)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // When user swipes app out of Recents, ask Android to revive background alerts cleanly
        if (TalaPrefsBridge.hasActiveSession(this) && TalaPrefsBridge.isBackgroundEnabled(this)) {
            val restartIntent = Intent(applicationContext, TalaLiveSyncService::class.java)
            val flags = PendingIntent.FLAG_ONE_SHOT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
            val pi = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                PendingIntent.getForegroundService(applicationContext, 991, restartIntent, flags)
            } else {
                PendingIntent.getService(applicationContext, 991, restartIntent, flags)
            }
            val alarm = getSystemService(Context.ALARM_SERVICE) as? AlarmManager
            alarm?.set(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + 2500L,
                pi
            )
            TalaSyncWorker.enqueueOneShot(applicationContext)
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        loopActive.set(false)
        isRunning.set(false)
        workerThread?.interrupt()
        workerThread = null
        super.onDestroy()
    }
}
