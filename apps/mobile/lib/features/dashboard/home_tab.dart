import 'package:flutter/material.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';
import '../../core/widgets/server_connection_sheet.dart';

class HomeTab extends StatelessWidget {
  final AppController controller;
  const HomeTab({super.key, required this.controller});

  num _kpiValue(Map<String, dynamic>? kpis, String key) {
    final raw = kpis?[key];
    if (raw is Map) return (raw['value'] ?? 0) as num;
    if (raw is num) return raw;
    return 0;
  }

  num? _kpiDelta(Map<String, dynamic>? kpis, String key) {
    final raw = kpis?[key];
    if (raw is Map && raw['delta'] is num) return raw['delta'] as num;
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final c = controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    final kpis = c.dashboard?['kpis'] as Map<String, dynamic>?;
    final salesPerf = c.dashboard?['salesPerformance'] as Map<String, dynamic>?;
    final recentInvoices = (salesPerf?['recentInvoices'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final alerts = (c.dashboard?['actionCenter'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

    return RefreshIndicator(
      color: gold,
      onRefresh: () => c.refreshAllSilent(),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 118),
        children: [
          // 3D Recessed Glass Period Switcher
          Container(
            padding: const EdgeInsets.all(5),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: isDark
                    ? const [Color(0xFF0E0E13), Color(0xFF17171E)]
                    : const [Color(0xFFEAE2D5), Color(0xFFF6F1E7)],
              ),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: isDark ? Colors.white.withOpacity(0.08) : TalaColors.lightBorder,
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withOpacity(isDark ? 0.45 : 0.06),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: Row(
              children: [
                _PeriodButton(
                  label: ar ? 'اليوم' : 'Today',
                  selected: c.period == DashboardPeriod.today,
                  onTap: () => c.setPeriod(DashboardPeriod.today),
                ),
                const SizedBox(width: 4),
                _PeriodButton(
                  label: ar ? '7 أيام' : '7 Days',
                  selected: c.period == DashboardPeriod.week,
                  onTap: () => c.setPeriod(DashboardPeriod.week),
                ),
                const SizedBox(width: 4),
                _PeriodButton(
                  label: ar ? 'هذا الشهر' : 'This Month',
                  selected: c.period == DashboardPeriod.month,
                  onTap: () => c.setPeriod(DashboardPeriod.month),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          if (c.errorMessage != null) ...[
            TalaGlassCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: TalaColors.danger.withOpacity(0.14),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: TalaColors.danger.withOpacity(0.38)),
                        ),
                        child: const Icon(
                          Icons.wifi_off_rounded,
                          color: TalaColors.danger,
                          size: 18,
                        ),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              c.errorMessage!,
                              style: TextStyle(
                                color: isDark ? TalaColors.darkTextPrimary : TalaColors.lightTextPrimary,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                height: 1.45,
                              ),
                            ),
                            if (c.lastSyncedAt != null) ...[
                              const SizedBox(height: 5),
                              Text(
                                ar
                                    ? 'تُعرض آخر بيانات محفوظة (${c.lastSyncedAt!.hour.toString().padLeft(2, '0')}:${c.lastSyncedAt!.minute.toString().padLeft(2, '0')})'
                                    : 'Showing cached snapshot (${c.lastSyncedAt!.hour.toString().padLeft(2, '0')}:${c.lastSyncedAt!.minute.toString().padLeft(2, '0')})',
                                style: TextStyle(fontSize: 11, color: muted),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: c.isDiscoveringServer
                              ? null
                              : () async {
                                  await c.autoDiscoverAndSwitch();
                                  await c.refreshAllSilent();
                                },
                          style: FilledButton.styleFrom(
                            backgroundColor: TalaColors.goldPrimary,
                            foregroundColor: const Color(0xFF14110B),
                            padding: const EdgeInsets.symmetric(vertical: 10),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          icon: c.isDiscoveringServer
                              ? const SizedBox(
                                  width: 14,
                                  height: 14,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Color(0xFF14110B),
                                  ),
                                )
                              : const Icon(Icons.radar_rounded, size: 16),
                          label: Text(
                            c.isDiscoveringServer
                                ? (ar ? 'جاري البحث...' : 'Scanning...')
                                : (ar ? 'بحث تلقائي' : 'Auto-Discover'),
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      OutlinedButton.icon(
                        onPressed: () => showServerConnectionSheet(context, c),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: gold,
                          side: BorderSide(color: gold.withOpacity(0.45)),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        icon: const Icon(Icons.tune_rounded, size: 15),
                        label: Text(
                          ar ? 'السيرفر' : 'Server',
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
          ],

          if (c.loadingDashboard && c.dashboard == null)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 64),
              child: Center(child: CircularProgressIndicator()),
            )
          else ...[
            // 4 Sculpted 3D Hero KPI Cards (padding: EdgeInsets.zero eliminates dead gap!)
            GridView.count(
              padding: EdgeInsets.zero,
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisSpacing: 13,
              mainAxisSpacing: 13,
              childAspectRatio: 1.24,
              children: [
                _ExecKpiTile(
                  label: ar ? 'صافي المبيعات' : 'Net Sales',
                  value: c.formatMoney(_kpiValue(kpis, 'netSales')),
                  delta: _kpiDelta(kpis, 'netSales'),
                  formatMoney: c.formatMoney,
                  goldAccent: true,
                ),
                _ExecKpiTile(
                  label: ar ? 'صافي ربح التشغيل' : 'Operating Profit',
                  value: c.formatMoney(_kpiValue(kpis, 'operatingResult')),
                  delta: _kpiDelta(kpis, 'operatingResult'),
                  formatMoney: c.formatMoney,
                  goldAccent: true,
                ),
                _ExecKpiTile(
                  label: ar ? 'النقدية بالصندوق' : 'Physical Cash',
                  value: c.formatMoney(_kpiValue(kpis, 'physicalCashBalance')),
                  subtitle: ar ? 'الخزائن النقدية فقط' : 'Cash drawer ledger',
                ),
                _ExecKpiTile(
                  label: ar ? 'البنك والبطاقات' : 'Bank & Cards',
                  value: c.formatMoney(_kpiValue(kpis, 'bankBalance')),
                  subtitle: ar ? 'منفصل عن الصندوق' : 'Separated from cash',
                ),
              ],
            ),
            const SizedBox(height: 14),

            // Secondary Executive 3D Glass Strip: Inventory Valuation + Supplier Payables
            TalaGlassCard(
              radius: 22,
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          ar ? 'تقييم المخزون (MWAC)' : 'Inventory Valuation',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: muted,
                            shadows: talaEngravedShadows(isDark),
                          ),
                        ),
                        const SizedBox(height: 5),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            c.formatMoney(_kpiValue(kpis, 'inventoryValuation')),
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                              shadows: talaEngravedShadows(isDark),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    width: 1,
                    height: 38,
                    margin: const EdgeInsets.symmetric(horizontal: 14),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.transparent,
                          isDark ? Colors.white24 : Colors.black12,
                          Colors.transparent,
                        ],
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          ar ? 'التزامات الموردين' : 'Supplier Payables',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: muted,
                            shadows: talaEngravedShadows(isDark),
                          ),
                        ),
                        const SizedBox(height: 5),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            c.formatMoney(_kpiValue(kpis, 'outstandingSupplierLiabilities')),
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                              color: _kpiValue(kpis, 'outstandingSupplierLiabilities') > 0
                                  ? TalaColors.warning
                                  : null,
                              shadows: talaEngravedShadows(isDark),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Action Center Alerts
            if (alerts.isNotEmpty) ...[
              const SizedBox(height: 20),
              Text(
                ar ? 'تنبيهات تشغيلية' : 'Action Queue',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.2,
                  shadows: talaEngravedShadows(isDark),
                ),
              ),
              const SizedBox(height: 10),
              ...alerts.take(4).map((a) {
                final sev = (a['severity'] ?? 'info').toString();
                final tone = sev == 'danger'
                    ? TalaColors.danger
                    : sev == 'warning'
                        ? TalaColors.warning
                        : gold;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: TalaGlassCard(
                    padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 13),
                    radius: 18,
                    child: Row(
                      children: [
                        Container(
                          width: 4,
                          height: 34,
                          decoration: BoxDecoration(
                            color: tone,
                            borderRadius: BorderRadius.circular(4),
                            boxShadow: [
                              BoxShadow(color: tone.withOpacity(0.55), blurRadius: 8),
                            ],
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (ar ? a['titleAr'] : a['title'])?.toString() ?? '',
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w700,
                                  shadows: talaEngravedShadows(isDark),
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                (ar ? a['descriptionAr'] : a['description'])?.toString() ?? '',
                                style: TextStyle(fontSize: 12, color: muted),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        TalaStatusPill(label: '${a['count'] ?? 0}', color: tone),
                      ],
                    ),
                  ),
                );
              }),
            ],

            // Latest Sales
            const SizedBox(height: 18),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  ar ? 'أحدث عمليات البيع' : 'Latest Sales',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.2,
                    shadows: talaEngravedShadows(isDark),
                  ),
                ),
                Text(
                  ar
                      ? '${_kpiValue(kpis, 'invoicesCount')} فاتورة'
                      : '${_kpiValue(kpis, 'invoicesCount')} invoices',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: muted),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (recentInvoices.isEmpty)
              TalaGlassCard(
                padding: const EdgeInsets.all(20),
                radius: 18,
                child: Center(
                  child: Text(
                    ar ? 'لا توجد فواتير مبيعات حديثة بعد' : 'No recent sales invoices yet',
                    style: TextStyle(color: muted, fontSize: 13),
                  ),
                ),
              )
            else
              ...recentInvoices.map((inv) {
                final cust = inv['customer'] as Map?;
                final custName = cust != null
                    ? (ar ? cust['nameAr'] : cust['name'])?.toString() ?? ''
                    : (ar ? 'عميل مباشر' : 'Walk-in');
                final status = (inv['status'] ?? 'COMPLETED').toString();
                final statusColor = status == 'COMPLETED'
                    ? TalaColors.success
                    : status == 'PARTIALLY_RETURNED'
                        ? TalaColors.warning
                        : TalaColors.danger;
                final statusLabel = status == 'COMPLETED'
                    ? (ar ? 'مكتمل' : 'Completed')
                    : status == 'PARTIALLY_RETURNED'
                        ? (ar ? 'مرتجع جزئي' : 'Partial Return')
                        : (ar ? 'مرتجع' : 'Returned');

                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: TalaGlassCard(
                    padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 13),
                    radius: 18,
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                (inv['invoiceNumber'] ?? '').toString(),
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: FontWeight.w800,
                                  shadows: talaEngravedShadows(isDark),
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(custName, style: TextStyle(fontSize: 12, color: muted)),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              c.formatMoney((inv['grandTotal'] ?? 0) as num),
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w800,
                                color: gold,
                                shadows: talaEngravedShadows(isDark, isGold: true),
                              ),
                            ),
                            const SizedBox(height: 5),
                            TalaStatusPill(label: statusLabel, color: statusColor),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ],
      ),
    );
  }
}

class _PeriodButton extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _PeriodButton({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(vertical: 10.5),
          decoration: BoxDecoration(
            gradient: selected
                ? const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Color(0xFFF0D79D),
                      Color(0xFFD6B26B),
                      Color(0xFFB3873B),
                    ],
                  )
                : null,
            borderRadius: BorderRadius.circular(13),
            border: selected
                ? Border.all(color: const Color(0x99FFF5D6), width: 0.9)
                : Border.all(color: Colors.transparent, width: 0.9),
            boxShadow: selected
                ? [
                    BoxShadow(
                      color: TalaColors.goldPrimary.withOpacity(0.35),
                      blurRadius: 14,
                      offset: const Offset(0, 5),
                    ),
                  ]
                : null,
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13,
              fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
              color: selected
                  ? const Color(0xFF14110B)
                  : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
            ),
          ),
        ),
      ),
    );
  }
}

class _ExecKpiTile extends StatelessWidget {
  final String label;
  final String value;
  final String? subtitle;
  final num? delta;
  final String Function(num)? formatMoney;
  final bool goldAccent;

  const _ExecKpiTile({
    required this.label,
    required this.value,
    this.subtitle,
    this.delta,
    this.formatMoney,
    this.goldAccent = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    return TalaGlassCard(
      goldAccent: goldAccent,
      radius: 22,
      padding: const EdgeInsets.fromLTRB(15, 15, 15, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: muted,
              shadows: talaEngravedShadows(isDark),
            ),
          ),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              value,
              style: TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.2,
                color: goldAccent ? gold : null,
                shadows: talaEngravedShadows(isDark, isGold: goldAccent),
              ),
            ),
          ),
          if (delta != null && formatMoney != null)
            Text(
              '${delta! >= 0 ? '↗ +' : '↘ '}${formatMoney!(delta!)}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w700,
                color: delta! >= 0 ? TalaColors.success : TalaColors.danger,
                shadows: talaEngravedShadows(isDark),
              ),
            )
          else if (subtitle != null)
            Text(
              subtitle!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w500,
                color: muted,
              ),
            )
          else
            const SizedBox(height: 12),
        ],
      ),
    );
  }
}
