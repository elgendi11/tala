package com.tala.erp.tala_owner_mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class TalaBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED ||
            action == "android.intent.action.QUICKBOOT_POWERON"
        ) {
            if (TalaPrefsBridge.hasActiveSession(context) && TalaPrefsBridge.isBackgroundEnabled(context)) {
                TalaSyncWorker.schedulePeriodic(context)
                TalaLiveSyncService.startSafe(context)
            }
        }
    }
}
