import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart';

class BackgroundSyncBridge {
  static const MethodChannel _channel = MethodChannel('com.tala.erp/background_sync');

  static Future<void> start() async {
    if (kIsWeb) return;
    try {
      await _channel.invokeMethod('startBackgroundSync');
    } catch (_) {}
  }

  static Future<void> stop() async {
    if (kIsWeb) return;
    try {
      await _channel.invokeMethod('stopBackgroundSync');
    } catch (_) {}
  }

  /// Returns true only if this eventId has NOT yet been notified natively.
  static Future<bool> markEventSeenIfNew(String eventId) async {
    if (kIsWeb) return true;
    try {
      final res = await _channel.invokeMethod<bool>('markEventSeen', {'id': eventId});
      return res ?? true;
    } catch (_) {
      return true;
    }
  }

  static Future<bool> isBatteryOptimizationIgnored() async {
    if (kIsWeb) return true;
    try {
      final res = await _channel.invokeMethod<bool>('isBatteryOptimizationIgnored');
      return res ?? true;
    } catch (_) {
      return true;
    }
  }

  static Future<bool> requestBatteryOptimizationExemption() async {
    if (kIsWeb) return false;
    try {
      final res = await _channel.invokeMethod<bool>('requestBatteryOptimizationExemption');
      return res ?? false;
    } catch (_) {
      return false;
    }
  }
}
