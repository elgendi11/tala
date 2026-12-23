import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import '../services/background_sync_bridge.dart';
import '../state/app_controller.dart';
import '../theme/tala_theme.dart';

Future<void> showServerConnectionSheet(
  BuildContext context,
  AppController controller, {
  void Function(String newUrl)? onSaved,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _ServerConnectionSheet(
      controller: controller,
      onSaved: onSaved,
    ),
  );
}

class _ServerConnectionSheet extends StatefulWidget {
  final AppController controller;
  final void Function(String newUrl)? onSaved;

  const _ServerConnectionSheet({
    required this.controller,
    this.onSaved,
  });

  @override
  State<_ServerConnectionSheet> createState() => _ServerConnectionSheetState();
}

class _ServerConnectionSheetState extends State<_ServerConnectionSheet> {
  late final TextEditingController _urlCtrl;
  bool _scanning = false;
  bool _testing = false;
  bool _batteryIgnored = true;
  String? _statusMsg;
  bool _statusOk = false;

  @override
  void initState() {
    super.initState();
    _urlCtrl = TextEditingController(text: widget.controller.serverUrl);
    _checkBatteryStatus();
  }

  Future<void> _checkBatteryStatus() async {
    if (kIsWeb) return;
    final ok = await BackgroundSyncBridge.isBatteryOptimizationIgnored();
    if (mounted) setState(() => _batteryIgnored = ok);
  }

  @override
  void dispose() {
    _urlCtrl.dispose();
    super.dispose();
  }

  Future<void> _autoDiscover() async {
    if (_scanning || _testing) return;
    final ar = widget.controller.isArabic;
    setState(() {
      _scanning = true;
      _statusMsg = ar
          ? 'جاري فحص الشبكة المحلية والروابط المحفوظة...'
          : 'Scanning Wi-Fi subnet and saved hosts...';
      _statusOk = false;
    });

    final found = await widget.controller.autoDiscoverAndSwitch();
    if (!mounted) return;

    if (found != null) {
      _urlCtrl.text = found;
      widget.onSaved?.call(found);
      setState(() {
        _scanning = false;
        _statusOk = true;
        _statusMsg = ar
            ? 'تم العثور على السيرفر والاتصال بنجاح: $found'
            : 'Connected to discovered server: $found';
      });
      if (widget.controller.isAuthenticated) {
        widget.controller.refreshAllSilent();
      }
    } else {
      setState(() {
        _scanning = false;
        _statusOk = false;
        _statusMsg = ar
            ? 'لم يُعثر على سيرفر في الشبكة الحالية. تأكد أن الهاتف وجهاز الماك على نفس الواي فاي.'
            : 'No TALA server found on the current Wi-Fi subnet.';
      });
    }
  }

  Future<void> _testAndSave() async {
    if (_scanning || _testing) return;
    final ar = widget.controller.isArabic;
    final candidate = _urlCtrl.text.trim();
    if (candidate.isEmpty) return;

    setState(() {
      _testing = true;
      _statusMsg = ar ? 'جاري فحص الاتصال بالرابط...' : 'Testing server health...';
      _statusOk = false;
    });

    final ok = await widget.controller.testAndConnectServer(candidate);
    if (!mounted) return;

    if (ok) {
      widget.onSaved?.call(widget.controller.serverUrl);
      Navigator.of(context).pop();
      return;
    }

    setState(() {
      _testing = false;
      _statusOk = false;
      _statusMsg = ar
          ? 'فشل الاتصال بهذا الرابط. تحقق من الدومين أو الاتصال بالإنترنت.'
          : 'Could not reach server. Check domain URL and internet connection.';
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;

    final quickHosts = <String>{
      AppController.productionServerUrl,
      c.serverUrl,
      ...c.savedServerUrls,
      'https://Mahmouds-MacBook-Pro.local:8443',
      'https://10.10.3.120:8443',
      'https://192.168.1.6:8443',
    }
        .where(
          (e) =>
              e.trim().isNotEmpty &&
              !e.toLowerCase().contains('trycloudflare.com'),
        )
        .toList();

    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF121319) : const Color(0xFFFFFFFF),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        border: Border(
          top: BorderSide(color: gold.withOpacity(0.45), width: 1.2),
        ),
      ),
      padding: EdgeInsets.fromLTRB(
        22,
        14,
        22,
        MediaQuery.of(context).viewInsets.bottom + 26,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withOpacity(0.35),
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: gold.withOpacity(0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: gold.withOpacity(0.35)),
                  ),
                  child: Icon(Icons.hub_rounded, color: gold, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        ar ? 'اتصال السيرفر التلقائي' : 'Server Connection & Discovery',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                      ),
                      Text(
                        c.sseConnected
                            ? (ar ? 'متصل الآن: ${c.serverUrl}' : 'Connected: ${c.serverUrl}')
                            : (ar ? 'الرابط الحالي: ${c.serverUrl}' : 'Current: ${c.serverUrl}'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        textDirection: TextDirection.ltr,
                        style: TextStyle(fontSize: 11.5, color: muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            SizedBox(
              height: 48,
              child: FilledButton.icon(
                onPressed: _scanning ? null : _autoDiscover,
                style: FilledButton.styleFrom(
                  backgroundColor: TalaColors.goldPrimary,
                  foregroundColor: const Color(0xFF14110B),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                ),
                icon: _scanning
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Color(0xFF14110B),
                        ),
                      )
                    : const Icon(Icons.radar_rounded, size: 19),
                label: Text(
                  _scanning
                      ? (ar ? 'جاري البحث عن السيرفر...' : 'Searching Wi-Fi...')
                      : (ar ? 'بحث تلقائي واكتشاف السيرفر' : 'Auto-Discover on Wi-Fi'),
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
              ),
            ),

            if (_statusMsg != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: (_statusOk ? TalaColors.success : TalaColors.warning)
                      .withOpacity(0.12),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: (_statusOk ? TalaColors.success : TalaColors.warning)
                        .withOpacity(0.4),
                  ),
                ),
                child: Text(
                  _statusMsg!,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: _statusOk ? TalaColors.success : TalaColors.warning,
                  ),
                ),
              ),
            ],

            const SizedBox(height: 16),
            Text(
              ar ? 'أو اختر من الروابط المسجلة' : 'Quick Hosts',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: muted),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: quickHosts.map((host) {
                final active = host == c.serverUrl;
                return GestureDetector(
                  onTap: () => _urlCtrl.text = host,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                    decoration: BoxDecoration(
                      color: active
                          ? gold.withOpacity(0.18)
                          : (isDark ? TalaColors.darkSurfaceElevated : TalaColors.lightSurfaceElevated),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: active ? gold : muted.withOpacity(0.25),
                      ),
                    ),
                    child: Text(
                      host.replaceFirst('https://', ''),
                      textDirection: TextDirection.ltr,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                        color: active ? gold : null,
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),

            const SizedBox(height: 16),
            Text(
              ar ? 'إدخال رابط مخصص (IP أو دومين)' : 'Custom URL / Domain',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: muted),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _urlCtrl,
              keyboardType: TextInputType.url,
              textDirection: TextDirection.ltr,
              decoration: const InputDecoration(
                hintText: AppController.productionServerUrl,
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () async {
                      await widget.controller.updateServerUrl(_urlCtrl.text);
                      widget.onSaved?.call(widget.controller.serverUrl);
                      if (context.mounted) Navigator.of(context).pop();
                    },
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(46),
                      side: BorderSide(color: muted.withOpacity(0.35)),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(13),
                      ),
                    ),
                    child: Text(ar ? 'حفظ فقط' : 'Save Only'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 2,
                  child: FilledButton(
                    onPressed: _testing ? null : _testAndSave,
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(46),
                      backgroundColor: gold.withOpacity(0.22),
                      foregroundColor: gold,
                      side: BorderSide(color: gold.withOpacity(0.55)),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(13),
                      ),
                    ),
                    child: _testing
                        ? SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: gold),
                          )
                        : Text(
                            ar ? 'فحص والاتصال' : 'Test & Connect',
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                  ),
                ),
              ],
            ),

            if (!kIsWeb) ...[
              const SizedBox(height: 18),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isDark ? TalaColors.darkSurfaceElevated : TalaColors.lightSurfaceElevated,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: c.backgroundAlertsEnabled ? gold.withOpacity(0.35) : muted.withOpacity(0.2),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.notifications_active_rounded, color: gold, size: 19),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                ar ? 'إشعارات الخلفية الدائمة' : 'Always-On Background Alerts',
                                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                              ),
                              Text(
                                ar
                                    ? 'تصل الإشعارات حتى لو كان التطبيق مغلقاً أو بعد إعادة تشغيل الهاتف'
                                    : 'Delivers sales alerts even when app is closed or rebooted',
                                style: TextStyle(fontSize: 11, color: muted),
                              ),
                            ],
                          ),
                        ),
                        Switch(
                          value: c.backgroundAlertsEnabled,
                          activeColor: gold,
                          onChanged: (val) async {
                            await c.setBackgroundAlertsEnabled(val);
                            if (mounted) setState(() {});
                          },
                        ),
                      ],
                    ),
                    if (c.backgroundAlertsEnabled && !_batteryIgnored) ...[
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        onPressed: () async {
                          await BackgroundSyncBridge.requestBatteryOptimizationExemption();
                          await Future.delayed(const Duration(milliseconds: 500));
                          await _checkBatteryStatus();
                        },
                        style: OutlinedButton.styleFrom(
                          foregroundColor: gold,
                          side: BorderSide(color: gold.withOpacity(0.45)),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        icon: const Icon(Icons.battery_saver_rounded, size: 16),
                        label: Text(
                          ar
                              ? 'استثناء توفير البطارية (لضمان عدم إيقاف الإشعارات)'
                              : 'Allow Unrestricted Background Battery',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
