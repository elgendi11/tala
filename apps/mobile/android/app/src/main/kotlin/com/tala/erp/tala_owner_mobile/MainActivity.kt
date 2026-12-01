package com.tala.erp.tala_owner_mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.tala.erp/background_sync"
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "startBackgroundSync" -> {
                        TalaSyncWorker.schedulePeriodic(this)
                        TalaLiveSyncService.startSafe(this)
                        result.success(true)
                    }
                    "stopBackgroundSync" -> {
                        TalaSyncWorker.cancelAll(this)
                        TalaLiveSyncService.stop(this)
                        result.success(true)
                    }
                    "markEventSeen" -> {
                        val eventId = call.argument<String>("id") ?: ""
                        val isNew = TalaPrefsBridge.markEventSeenIfNew(this, eventId)
                        result.success(isNew)
                    }
                    "isBatteryOptimizationIgnored" -> {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                            result.success(pm?.isIgnoringBatteryOptimizations(packageName) == true)
                        } else {
                            result.success(true)
                        }
                    }
                    "requestBatteryOptimizationExemption" -> {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
                            if (pm?.isIgnoringBatteryOptimizations(packageName) == false) {
                                try {
                                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                                        data = Uri.parse("package:$packageName")
                                    }
                                    startActivity(intent)
                                    result.success(true)
                                    return@setMethodCallHandler
                                } catch (_: Exception) {
                                }
                            }
                        }
                        result.success(false)
                    }
                    else -> result.notImplemented()
                }
            }
    }
}
