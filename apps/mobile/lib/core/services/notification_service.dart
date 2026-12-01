import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

class TalaNotificationService {
  static final TalaNotificationService _instance = TalaNotificationService._();
  factory TalaNotificationService() => _instance;
  TalaNotificationService._();

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  int _nextId = 1000;

  Future<void> init() async {
    if (_initialized || kIsWeb) {
      _initialized = true;
      return;
    }

    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidInit);
    await _plugin.initialize(settings);

    final androidPlugin =
        _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    await androidPlugin?.requestNotificationsPermission();

    const channel = AndroidNotificationChannel(
      'tala_sales_live',
      'TALA Live Sales & Alerts',
      description: 'Instant notifications when sales, returns, or inventory updates occur.',
      importance: Importance.high,
      playSound: true,
      enableVibration: true,
    );
    await androidPlugin?.createNotificationChannel(channel);
    _initialized = true;
  }

  Future<void> showSaleNotification({
    required String title,
    required String body,
  }) async {
    if (kIsWeb) return;
    if (!_initialized) await init();

    const androidDetails = AndroidNotificationDetails(
      'tala_sales_live',
      'TALA Live Sales & Alerts',
      channelDescription: 'Instant notifications for TALA ERP operations.',
      importance: Importance.high,
      priority: Priority.high,
      playSound: true,
      enableVibration: true,
    );

    const details = NotificationDetails(android: androidDetails);
    await _plugin.show(_nextId++, title, body, details);
  }
}
