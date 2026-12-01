package com.tala.erp.tala_owner_mobile

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object TalaNotifier {
    const val CHANNEL_BG_STATUS = "tala_bg_sync"
    const val CHANNEL_LIVE_ALERTS = "tala_sales_live"
    const val FG_NOTIFICATION_ID = 71001

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val bgChannel = NotificationChannel(
            CHANNEL_BG_STATUS,
            "TALA Background Sync",
            NotificationManager.IMPORTANCE_MIN
        ).apply {
            description = "Keeps TALA live sales and stock alerts active even when app UI is closed."
            setShowBadge(false)
            enableLights(false)
            enableVibration(false)
            setSound(null, null)
        }
        mgr.createNotificationChannel(bgChannel)

        val liveChannel = NotificationChannel(
            CHANNEL_LIVE_ALERTS,
            "TALA Live Sales & Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Instant notifications when sales, returns, or inventory updates occur."
            enableVibration(true)
            enableLights(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        mgr.createNotificationChannel(liveChannel)
    }

    private fun launchPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
        return PendingIntent.getActivity(context, 0, intent, flags)
    }

    fun buildForegroundNotification(
        context: Context,
        connected: Boolean,
        isArabic: Boolean
    ): Notification {
        ensureChannels(context)
        val title = if (isArabic) "تلا • الإشعارات الفورية مفعلة" else "TALA • Live Alerts Active"
        val body = if (connected) {
            if (isArabic) "متصل بالسيرفر لاستقبال إشعارات المبيعات والمخزون لحظياً" else "Connected for instant sales & inventory alerts"
        } else {
            if (isArabic) "في انتظار اتصال الشبكة لإعادة المزامنة تلقائياً" else "Waiting for network to resume live sync"
        }

        return NotificationCompat.Builder(context, CHANNEL_BG_STATUS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(launchPendingIntent(context))
            .build()
    }

    fun updateForegroundStatus(context: Context, connected: Boolean, isArabic: Boolean) {
        if (!canPostNotifications(context)) return
        val notification = buildForegroundNotification(context, connected, isArabic)
        NotificationManagerCompat.from(context).notify(FG_NOTIFICATION_ID, notification)
    }

    fun showEventNotification(
        context: Context,
        eventId: String,
        title: String,
        body: String
    ) {
        if (!canPostNotifications(context)) return
        ensureChannels(context)

        val notification = NotificationCompat.Builder(context, CHANNEL_LIVE_ALERTS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(launchPendingIntent(context))
            .build()

        val notifId = (eventId.hashCode() and 0x7FFFFFFF).let { if (it == FG_NOTIFICATION_ID) it + 1 else it }
        NotificationManagerCompat.from(context).notify(notifId, notification)
    }

    fun canPostNotifications(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        }
        return true
    }
}
