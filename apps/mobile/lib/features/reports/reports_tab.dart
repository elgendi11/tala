import 'dart:math' as math;
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' hide TextDirection;
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';

class ReportsTab extends StatefulWidget {
  final AppController controller;
  const ReportsTab({super.key, required this.controller});

  @override
  State<ReportsTab> createState() => _ReportsTabState();
}

class _ReportsTabState extends State<ReportsTab> {
  int _section = 0; // 0 = Analytics, 1 = Live Notifications Feed
  int? _selectedBarIndex;

  String _formatCompactMetric(double value) {
    final abs = value.abs();
    if (abs >= 1000000) return '${(value / 1000000).toStringAsFixed(1)}M';
    if (abs >= 1000) {
      final k = value / 1000;
      return k >= 10 ? '${k.toStringAsFixed(0)}K' : '${k.toStringAsFixed(1)}K';
    }
    return value.toStringAsFixed(0);
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    final kpis = c.dashboard?['kpis'] as Map<String, dynamic>?;
    final netSalesRaw = kpis?['netSales'];
    final netSalesValue = netSalesRaw is Map
        ? ((netSalesRaw['value'] ?? 0) as num).toDouble()
        : ((netSalesRaw ?? 0) as num).toDouble();

    final salesPerf = c.dashboard?['salesPerformance'] as Map<String, dynamic>?;
    final avgInvRaw = salesPerf?['averageInvoiceValue'];
    final avgInvValue = avgInvRaw is Map
        ? ((avgInvRaw['value'] ?? 0) as num).toDouble()
        : ((avgInvRaw ?? 0) as num).toDouble();
    final returnRatePct = ((salesPerf?['returnRatePct'] ?? 0) as num).toDouble();
    final returnsCount = ((salesPerf?['returnsCount'] ?? 0) as num).toInt();

    final trend = (salesPerf?['trend'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final categories = (salesPerf?['byCategory'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
    final bestProducts = (salesPerf?['bestSellingProducts'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

    final totalCatSales = categories.fold<double>(
      0,
      (sum, cat) => sum + ((cat['netSales'] ?? 0) as num).toDouble(),
    );
    final maxCat = categories.fold<double>(
      1,
      (m, cat) => math.max(m, ((cat['netSales'] ?? 0) as num).toDouble()),
    );

    final activeIdx = trend.isEmpty
        ? -1
        : (_selectedBarIndex != null &&
                _selectedBarIndex! >= 0 &&
                _selectedBarIndex! < trend.length)
            ? _selectedBarIndex!
            : trend.length - 1;

    return RefreshIndicator(
      color: gold,
      onRefresh: () async {
        await c.refreshDashboard();
        await c.refreshRecentEvents();
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 118),
        children: [
          // 1. Sculpted 3D Recessed Mode Switcher (Analytics vs Live Feed)
          _RecessedGlassTrack(
            isDark: isDark,
            child: Row(
              children: [
                _GlassSegmentPill(
                  icon: Icons.insights_rounded,
                  label: ar ? 'التقارير والتحليلات' : 'Analytics',
                  selected: _section == 0,
                  onTap: () => setState(() => _section = 0),
                ),
                const SizedBox(width: 4),
                _GlassSegmentPill(
                  icon: Icons.bolt_rounded,
                  label: ar
                      ? 'الإشعارات (${c.liveEvents.length})'
                      : 'Live Feed (${c.liveEvents.length})',
                  selected: _section == 1,
                  onTap: () {
                    c.markEventsRead();
                    setState(() => _section = 1);
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          if (_section == 0) ...[
            // 2. Synced Period Switcher (Today / 7 Days / This Month)
            _RecessedGlassTrack(
              isDark: isDark,
              padding: const EdgeInsets.all(4),
              radius: 15,
              child: Row(
                children: [
                  _MiniPeriodChip(
                    label: ar ? 'اليوم' : 'Today',
                    selected: c.period == DashboardPeriod.today,
                    onTap: () {
                      setState(() => _selectedBarIndex = null);
                      c.setPeriod(DashboardPeriod.today);
                    },
                  ),
                  const SizedBox(width: 4),
                  _MiniPeriodChip(
                    label: ar ? '7 أيام' : '7 Days',
                    selected: c.period == DashboardPeriod.week,
                    onTap: () {
                      setState(() => _selectedBarIndex = null);
                      c.setPeriod(DashboardPeriod.week);
                    },
                  ),
                  const SizedBox(width: 4),
                  _MiniPeriodChip(
                    label: ar ? 'هذا الشهر' : 'This Month',
                    selected: c.period == DashboardPeriod.month,
                    onTap: () {
                      setState(() => _selectedBarIndex = null);
                      c.setPeriod(DashboardPeriod.month);
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // 3. Compact 3-Column Report Clarity Strip
            TalaGlassCard(
              goldAccent: true,
              radius: 22,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              child: Row(
                children: [
                  Expanded(
                    child: _ReportMetricCell(
                      label: ar ? 'صافي المبيعات' : 'Net Sales',
                      value: c.formatMoney(netSalesValue),
                      valueColor: gold,
                      isDark: isDark,
                    ),
                  ),
                  _VerticalHairline(isDark: isDark),
                  Expanded(
                    child: _ReportMetricCell(
                      label: ar ? 'متوسط الفاتورة' : 'Avg Invoice',
                      value: c.formatMoney(avgInvValue),
                      isDark: isDark,
                    ),
                  ),
                  _VerticalHairline(isDark: isDark),
                  Expanded(
                    child: _ReportMetricCell(
                      label: ar ? 'المرتجع' : 'Returns',
                      value: '${returnRatePct.toStringAsFixed(1)}%',
                      sub: ar ? '$returnsCount عملية' : '$returnsCount ops',
                      valueColor: returnRatePct > 10 ? TalaColors.warning : TalaColors.success,
                      isDark: isDark,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // 4. Frosted Liquid-Glass Sales Performance Trend Card
            _buildSalesTrendCard(
              context: context,
              c: c,
              ar: ar,
              isDark: isDark,
              gold: gold,
              muted: muted,
              trend: trend,
              activeIdx: activeIdx,
            ),
            const SizedBox(height: 14),

            // 5. Liquid-Glass Category Breakdown Card
            _buildCategoryBreakdownCard(
              c: c,
              ar: ar,
              isDark: isDark,
              gold: gold,
              muted: muted,
              categories: categories,
              totalCatSales: totalCatSales,
              maxCat: maxCat,
            ),

            // 6. Top Selling Pieces (when available from report)
            if (bestProducts.isNotEmpty) ...[
              const SizedBox(height: 14),
              _buildBestProductsCard(
                c: c,
                ar: ar,
                isDark: isDark,
                gold: gold,
                muted: muted,
                bestProducts: bestProducts,
              ),
            ],
          ] else ...[
            _buildLiveEventsFeed(c: c, ar: ar, isDark: isDark, gold: gold, muted: muted),
          ],
        ],
      ),
    );
  }

  Widget _buildSalesTrendCard({
    required BuildContext context,
    required AppController c,
    required bool ar,
    required bool isDark,
    required Color gold,
    required Color muted,
    required List<Map<String, dynamic>> trend,
    required int activeIdx,
  }) {
    final activePoint = activeIdx >= 0 ? trend[activeIdx] : null;
    final activeNet = activePoint != null ? ((activePoint['netSales'] ?? 0) as num).toDouble() : 0.0;
    final activeInv = activePoint != null ? ((activePoint['invoicesCount'] ?? 0) as num).toInt() : 0;
    final activeRefund = activePoint != null ? ((activePoint['refundsTotal'] ?? 0) as num).toDouble() : 0.0;
    final activeDate = activePoint != null ? (activePoint['period'] ?? '').toString() : '';

    final maxVal = math.max(
      1.0,
      trend.fold<double>(
        0,
        (m, p) => math.max(
          m,
          math.max(
            ((p['netSales'] ?? 0) as num).toDouble(),
            ((p['refundsTotal'] ?? 0) as num).toDouble(),
          ),
        ),
      ),
    );
    final hasAnyRefunds = trend.any((p) => ((p['refundsTotal'] ?? 0) as num).toDouble() > 0);

    return TalaGlassCard(
      goldAccent: true,
      radius: 24,
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Header with sculpted medallion icon
          Row(
            children: [
              _CardIconMedallion(icon: Icons.bar_chart_rounded, gold: gold, isDark: isDark),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ar ? 'اتجاه أداء المبيعات' : 'Sales Performance Trend',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        shadows: talaEngravedShadows(isDark),
                      ),
                    ),
                    Text(
                      ar ? 'اضغط على أي عمود لعرض تفاصيل اليوم' : 'Tap any glass column to inspect day details',
                      style: TextStyle(fontSize: 11, color: muted),
                    ),
                  ],
                ),
              ),
            ],
          ),

          if (activePoint != null) ...[
            const SizedBox(height: 14),
            // Frosted HUD Selected Day Summary Strip
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(14),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: isDark
                      ? [const Color(0x30D8B474), const Color(0x12181820)]
                      : [const Color(0x38D8B474), const Color(0xFFFFFFFF)],
                ),
                border: Border.all(color: gold.withOpacity(0.38)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          activeDate,
                          textDirection: TextDirection.ltr,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: muted,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          c.formatMoney(activeNet),
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: gold,
                            shadows: talaEngravedShadows(isDark, isGold: true),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      TalaStatusPill(
                        label: ar ? '$activeInv فاتورة' : '$activeInv invoices',
                        color: gold,
                      ),
                      if (activeRefund > 0) ...[
                        const SizedBox(height: 4),
                        Text(
                          ar
                              ? 'مرتجع: ${c.formatMoney(activeRefund)}'
                              : 'Refunds: ${c.formatMoney(activeRefund)}',
                          style: const TextStyle(
                            fontSize: 11,
                            color: TalaColors.danger,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ],

          const SizedBox(height: 14),

          if (trend.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 34, horizontal: 16),
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF0B0C10) : const Color(0xFFF3EDE1),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: isDark ? Colors.white.withOpacity(0.07) : TalaColors.lightBorder,
                ),
              ),
              child: Center(
                child: Text(
                  ar ? 'لا توجد مبيعات مسجلة في هذه الفترة' : 'No sales trend data in period',
                  style: TextStyle(color: muted, fontSize: 13),
                ),
              ),
            )
          else
            // Frosted Glass Chart Stage with Gridlines & Y-axis Ticks
            Container(
              height: 224,
              padding: const EdgeInsets.fromLTRB(12, 16, 12, 12),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: isDark
                      ? const [Color(0xFF0A0B0F), Color(0xFF111218)]
                      : const [Color(0xFFF6F1E7), Color(0xFFEDE4D4)],
                ),
                border: Border.all(
                  color: isDark ? Colors.white.withOpacity(0.08) : TalaColors.lightBorder,
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(isDark ? 0.55 : 0.05),
                    blurRadius: 12,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Stack(
                children: [
                  // Horizontal Dashed Reference Lines + Scale Labels
                  Positioned.fill(
                    bottom: 24,
                    top: 18,
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        _ChartGridLine(
                          label: _formatCompactMetric(maxVal),
                          isDark: isDark,
                          muted: muted,
                        ),
                        _ChartGridLine(
                          label: _formatCompactMetric(maxVal * 0.66),
                          isDark: isDark,
                          muted: muted,
                        ),
                        _ChartGridLine(
                          label: _formatCompactMetric(maxVal * 0.33),
                          isDark: isDark,
                          muted: muted,
                        ),
                        _ChartGridLine(
                          label: '0',
                          isDark: isDark,
                          muted: muted,
                          solid: true,
                        ),
                      ],
                    ),
                  ),

                  // Frosted Translucent Glass Bars
                  Positioned.fill(
                    child: Padding(
                      padding: const EdgeInsetsDirectional.only(start: 34),
                      child: LayoutBuilder(
                        builder: (context, constraints) {
                          final visibleTrend = trend.take(14).toList();
                          final needsScroll = visibleTrend.length > 7;
                          final slotWidth = needsScroll
                              ? 52.0
                              : math.max(44.0, constraints.maxWidth / visibleTrend.length);

                          final barRow = Row(
                            mainAxisAlignment: needsScroll
                                ? MainAxisAlignment.start
                                : MainAxisAlignment.spaceEvenly,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: List.generate(visibleTrend.length, (i) {
                              final point = visibleTrend[i];
                              final val = ((point['netSales'] ?? 0) as num).toDouble();
                              final refund = ((point['refundsTotal'] ?? 0) as num).toDouble();
                              final ratio = val <= 0 ? 0.04 : (val / maxVal).clamp(0.08, 1.0);
                              final refundRatio = refund <= 0 ? 0.0 : (refund / maxVal).clamp(0.06, 1.0);
                              final rawPeriod = (point['period'] ?? '').toString();
                              final shortLabel = rawPeriod.length >= 10
                                  ? rawPeriod.substring(5, 10)
                                  : rawPeriod;
                              final isSelected = i == activeIdx;

                              return GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTap: () => setState(() => _selectedBarIndex = i),
                                child: SizedBox(
                                  width: slotWidth,
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.end,
                                    children: [
                                      Text(
                                        _formatCompactMetric(val),
                                        textDirection: TextDirection.ltr,
                                        maxLines: 1,
                                        overflow: TextOverflow.clip,
                                        style: TextStyle(
                                          fontSize: 10,
                                          fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                                          color: isSelected ? gold : muted,
                                        ),
                                      ),
                                      const SizedBox(height: 5),
                                      Expanded(
                                        child: Align(
                                          alignment: Alignment.bottomCenter,
                                          child: Row(
                                            mainAxisAlignment: MainAxisAlignment.center,
                                            crossAxisAlignment: CrossAxisAlignment.end,
                                            children: [
                                              _FrostedGlassBar(
                                                heightFactor: ratio,
                                                selected: isSelected,
                                                isDark: isDark,
                                              ),
                                              if (refundRatio > 0) ...[
                                                const SizedBox(width: 4),
                                                _FrostedRefundBar(
                                                  heightFactor: refundRatio,
                                                  isDark: isDark,
                                                ),
                                              ],
                                            ],
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                      Text(
                                        shortLabel,
                                        textDirection: TextDirection.ltr,
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: isSelected ? FontWeight.w800 : FontWeight.w500,
                                          color: isSelected ? gold : muted,
                                        ),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            }),
                          );

                          if (!needsScroll) return barRow;
                          return SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: barRow,
                          );
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),

          if (trend.isNotEmpty) ...[
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _LegendGem(
                  color: const Color(0xFFF3DDA4),
                  label: ar ? 'صافي المبيعات' : 'Net Sales',
                  muted: muted,
                ),
                if (hasAnyRefunds) ...[
                  const SizedBox(width: 18),
                  _LegendGem(
                    color: TalaColors.danger,
                    label: ar ? 'المرتجعات' : 'Refunds',
                    muted: muted,
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildCategoryBreakdownCard({
    required AppController c,
    required bool ar,
    required bool isDark,
    required Color gold,
    required Color muted,
    required List<Map<String, dynamic>> categories,
    required double totalCatSales,
    required double maxCat,
  }) {
    return TalaGlassCard(
      radius: 24,
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              _CardIconMedallion(icon: Icons.donut_large_rounded, gold: gold, isDark: isDark),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ar ? 'توزيع المبيعات حسب الفئة' : 'Sales by Category',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        shadows: talaEngravedShadows(isDark),
                      ),
                    ),
                    Text(
                      ar
                          ? 'إجمالي الفئات: ${c.formatMoney(totalCatSales)}'
                          : 'Category Total: ${c.formatMoney(totalCatSales)}',
                      style: TextStyle(fontSize: 11.5, color: muted),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),

          if (categories.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Text(
                ar ? 'لا توجد مبيعات فئات في الفترة المختارة' : 'No category breakdown available',
                style: TextStyle(color: muted, fontSize: 13),
              ),
            )
          else
            ...List.generate(categories.length, (idx) {
              final cat = categories[idx];
              final val = ((cat['netSales'] ?? 0) as num).toDouble();
              final units = ((cat['unitsSold'] ?? 0) as num).toInt();
              final fillRatio = (val / maxCat).clamp(0.05, 1.0);
              final sharePct = totalCatSales > 0 ? (val / totalCatSales) * 100 : 0.0;
              final title = (ar ? cat['labelAr'] : cat['label'])?.toString() ?? '';

              return Padding(
                padding: EdgeInsets.only(bottom: idx == categories.length - 1 ? 0 : 12),
                child: Container(
                  padding: const EdgeInsets.all(13),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(16),
                    color: isDark ? const Color(0xFF0D0E13) : const Color(0xFFF6F1E7),
                    border: Border.all(
                      color: isDark ? Colors.white.withOpacity(0.07) : TalaColors.lightBorder,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              title,
                              style: const TextStyle(
                                fontSize: 13.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: gold.withOpacity(0.14),
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: gold.withOpacity(0.32)),
                            ),
                            child: Text(
                              '${sharePct.toStringAsFixed(1)}%',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: gold,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      _FrostedGlassProgressBar(
                        value: fillRatio,
                        isDark: isDark,
                        primaryLeader: idx == 0,
                      ),
                      const SizedBox(height: 8),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            ar ? '$units قطعة مباعة' : '$units units sold',
                            style: TextStyle(fontSize: 11.5, color: muted),
                          ),
                          Text(
                            c.formatMoney(val),
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w800,
                              color: gold,
                              shadows: talaEngravedShadows(isDark, isGold: true),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildBestProductsCard({
    required AppController c,
    required bool ar,
    required bool isDark,
    required Color gold,
    required Color muted,
    required List<Map<String, dynamic>> bestProducts,
  }) {
    final visible = bestProducts.take(5).toList();
    return TalaGlassCard(
      radius: 24,
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              _CardIconMedallion(icon: Icons.workspace_premium_rounded, gold: gold, isDark: isDark),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ar ? 'الأصناف الأكثر مبيعاً وربحية' : 'Best-Selling Pieces',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        shadows: talaEngravedShadows(isDark),
                      ),
                    ),
                    Text(
                      ar ? 'أعلى الأصناف مبيعاً خلال الفترة' : 'Top revenue contributors in period',
                      style: TextStyle(fontSize: 11, color: muted),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          ...List.generate(visible.length, (i) {
            final item = visible[i];
            final name = (ar ? item['labelAr'] : item['label'])?.toString() ?? '';
            final units = ((item['unitsSold'] ?? 0) as num).toInt();
            final net = ((item['netSales'] ?? 0) as num).toDouble();
            final margin = ((item['grossMarginPct'] ?? 0) as num).toDouble();

            return Padding(
              padding: EdgeInsets.only(bottom: i == visible.length - 1 ? 0 : 9),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(14),
                  color: isDark ? const Color(0xFF0D0E13) : const Color(0xFFF6F1E7),
                  border: Border.all(
                    color: i == 0
                        ? gold.withOpacity(0.4)
                        : (isDark ? Colors.white.withOpacity(0.06) : TalaColors.lightBorder),
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 26,
                      height: 26,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(8),
                        gradient: i == 0
                            ? const LinearGradient(
                                colors: [Color(0xFFF3DDA4), Color(0xFFB68B40)],
                              )
                            : null,
                        color: i == 0
                            ? null
                            : (isDark ? Colors.white.withOpacity(0.06) : Colors.black.withOpacity(0.05)),
                      ),
                      child: Text(
                        '${i + 1}',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: i == 0 ? const Color(0xFF14110B) : muted,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                          ),
                          Text(
                            ar
                                ? '$units قطعة • هامش ${margin.toStringAsFixed(0)}%'
                                : '$units units • ${margin.toStringAsFixed(0)}% margin',
                            style: TextStyle(fontSize: 11, color: muted),
                          ),
                        ],
                      ),
                    ),
                    Text(
                      c.formatMoney(net),
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        color: gold,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildLiveEventsFeed({
    required AppController c,
    required bool ar,
    required bool isDark,
    required Color gold,
    required Color muted,
  }) {
    if (c.liveEvents.isEmpty) {
      return TalaGlassCard(
        radius: 22,
        padding: const EdgeInsets.all(28),
        child: Column(
          children: [
            _CardIconMedallion(icon: Icons.notifications_none_rounded, gold: gold, isDark: isDark),
            const SizedBox(height: 12),
            Text(
              ar
                  ? 'ستظهر هنا إشعارات المبيعات والعمليات فور حدوثها'
                  : 'Live sale & operational notifications will appear here in real time',
              textAlign: TextAlign.center,
              style: TextStyle(color: muted, fontSize: 13),
            ),
          ],
        ),
      );
    }

    return Column(
      children: c.liveEvents.map((ev) {
        final tone = ev.type == 'SALE_COMPLETED'
            ? TalaColors.success
            : ev.type == 'SALE_RETURNED'
                ? TalaColors.danger
                : gold;
        final icon = ev.type == 'SALE_COMPLETED'
            ? Icons.shopping_bag_rounded
            : ev.type == 'SALE_RETURNED'
                ? Icons.assignment_return_rounded
                : Icons.local_offer_rounded;
        final timeStr = DateFormat('HH:mm:ss').format(ev.createdAt.toLocal());

        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: TalaGlassCard(
            radius: 18,
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(11),
                    color: tone.withOpacity(0.14),
                    border: Border.all(color: tone.withOpacity(0.42)),
                  ),
                  child: Icon(icon, size: 18, color: tone),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        ar ? ev.titleAr : ev.title,
                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        ar ? ev.messageAr : ev.message,
                        style: TextStyle(fontSize: 12, color: muted, height: 1.35),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (ev.amount != null) ...[
                      Text(
                        c.formatMoney(ev.amount!),
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: tone,
                        ),
                      ),
                      const SizedBox(height: 3),
                    ],
                    Text(
                      timeStr,
                      textDirection: TextDirection.ltr,
                      style: TextStyle(fontSize: 10.5, color: muted),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }
}

class _RecessedGlassTrack extends StatelessWidget {
  final Widget child;
  final bool isDark;
  final EdgeInsetsGeometry padding;
  final double radius;

  const _RecessedGlassTrack({
    required this.child,
    required this.isDark,
    this.padding = const EdgeInsets.all(5),
    this.radius = 18,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isDark
              ? const [Color(0xFF0D0E13), Color(0xFF171820)]
              : const [Color(0xFFE9E0D1), Color(0xFFF6F1E7)],
        ),
        borderRadius: BorderRadius.circular(radius),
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
      child: child,
    );
  }
}

class _GlassSegmentPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _GlassSegmentPill({
    required this.icon,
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
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
          decoration: BoxDecoration(
            gradient: selected
                ? const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Color(0xFFF2DAA1),
                      Color(0xFFD6B26B),
                      Color(0xFFB3873B),
                    ],
                  )
                : null,
            borderRadius: BorderRadius.circular(13),
            border: Border.all(
              color: selected ? const Color(0x99FFF5D6) : Colors.transparent,
              width: 0.9,
            ),
            boxShadow: selected
                ? [
                    BoxShadow(
                      color: TalaColors.goldPrimary.withOpacity(0.35),
                      blurRadius: 14,
                      offset: const Offset(0, 4),
                    ),
                  ]
                : null,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 15,
                color: selected
                    ? const Color(0xFF14110B)
                    : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
              ),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: selected
                        ? const Color(0xFF14110B)
                        : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MiniPeriodChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _MiniPeriodChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          padding: const EdgeInsets.symmetric(vertical: 7.5),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(11),
            color: selected ? gold.withOpacity(0.18) : Colors.transparent,
            border: Border.all(
              color: selected ? gold.withOpacity(0.55) : Colors.transparent,
            ),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12,
              fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
              color: selected
                  ? gold
                  : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
            ),
          ),
        ),
      ),
    );
  }
}

class _CardIconMedallion extends StatelessWidget {
  final IconData icon;
  final Color gold;
  final bool isDark;

  const _CardIconMedallion({
    required this.icon,
    required this.gold,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 38,
      height: 38,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(11),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isDark
              ? [const Color(0x38F3DDA4), const Color(0x12D8B474)]
              : [const Color(0x66F3DDA4), const Color(0x28B68B40)],
        ),
        border: Border.all(color: gold.withOpacity(0.45)),
        boxShadow: [
          BoxShadow(
            color: gold.withOpacity(0.18),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Icon(icon, size: 19, color: gold),
    );
  }
}

class _ReportMetricCell extends StatelessWidget {
  final String label;
  final String value;
  final String? sub;
  final Color? valueColor;
  final bool isDark;

  const _ReportMetricCell({
    required this.label,
    required this.value,
    this.sub,
    this.valueColor,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: muted),
        ),
        const SizedBox(height: 5),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            value,
            style: TextStyle(
              fontSize: 14.5,
              fontWeight: FontWeight.w800,
              color: valueColor ?? (isDark ? TalaColors.darkTextPrimary : TalaColors.lightTextPrimary),
            ),
          ),
        ),
        if (sub != null) ...[
          const SizedBox(height: 2),
          Text(
            sub!,
            style: TextStyle(fontSize: 10, color: muted),
          ),
        ],
      ],
    );
  }
}

class _VerticalHairline extends StatelessWidget {
  final bool isDark;
  const _VerticalHairline({required this.isDark});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 1,
      height: 36,
      margin: const EdgeInsets.symmetric(horizontal: 6),
      color: isDark ? Colors.white.withOpacity(0.1) : TalaColors.lightBorder,
    );
  }
}

class _ChartGridLine extends StatelessWidget {
  final String label;
  final bool isDark;
  final Color muted;
  final bool solid;

  const _ChartGridLine({
    required this.label,
    required this.isDark,
    required this.muted,
    this.solid = false,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(
          width: 30,
          child: Text(
            label,
            textDirection: TextDirection.ltr,
            style: TextStyle(fontSize: 9.5, color: muted, fontWeight: FontWeight.w600),
          ),
        ),
        const SizedBox(width: 4),
        Expanded(
          child: Container(
            height: 1,
            color: (isDark ? Colors.white : Colors.black).withOpacity(solid ? 0.14 : 0.065),
          ),
        ),
      ],
    );
  }
}

/// Sleek Translucent Frosted Champagne-Glass Column Bar
class _FrostedGlassBar extends StatelessWidget {
  final double heightFactor;
  final bool selected;
  final bool isDark;

  const _FrostedGlassBar({
    required this.heightFactor,
    required this.selected,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final topColor = selected
        ? (isDark ? const Color(0x99F8E5B3) : const Color(0xCCDFB462))
        : (isDark ? const Color(0x5AEAD196) : const Color(0x88D8B474));
    final midColor = selected
        ? (isDark ? const Color(0x47D8B474) : const Color(0x99C89C4B))
        : (isDark ? const Color(0x28D8B474) : const Color(0x55B88E40));
    final bottomColor = selected
        ? (isDark ? const Color(0x1AB68B40) : const Color(0x44A87B2D))
        : (isDark ? const Color(0x0CB68B40) : const Color(0x229A7228));
    final borderColor = selected
        ? const Color(0xE6F7E4B2)
        : (isDark ? const Color(0x66D8B474) : const Color(0x99B68B40));

    return FractionallySizedBox(
      heightFactor: heightFactor,
      alignment: Alignment.bottomCenter,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
        width: selected ? 26 : 22,
        decoration: BoxDecoration(
          borderRadius: const BorderRadius.vertical(
            top: Radius.circular(9),
            bottom: Radius.circular(4),
          ),
          boxShadow: selected
              ? [
                  BoxShadow(
                    color: TalaColors.goldPrimary.withOpacity(isDark ? 0.34 : 0.28),
                    blurRadius: 16,
                    spreadRadius: -2,
                    offset: const Offset(0, 4),
                  ),
                ]
              : null,
        ),
        child: ClipRRect(
          borderRadius: const BorderRadius.vertical(
            top: Radius.circular(9),
            bottom: Radius.circular(4),
          ),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
            child: Stack(
              children: [
                // Frosted Champagne Translucent Fill + Luminous Rim
                Container(
                  decoration: BoxDecoration(
                    borderRadius: const BorderRadius.vertical(
                      top: Radius.circular(9),
                      bottom: Radius.circular(4),
                    ),
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [topColor, midColor, bottomColor],
                      stops: const [0.0, 0.48, 1.0],
                    ),
                    border: Border.all(
                      color: borderColor,
                      width: selected ? 1.3 : 1.0,
                    ),
                  ),
                ),
                // Top Specular Jewel Cap
                Positioned(
                  top: 0,
                  left: 2,
                  right: 2,
                  height: 2.5,
                  child: Container(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(999),
                      color: Colors.white.withOpacity(selected ? 0.78 : 0.42),
                    ),
                  ),
                ),
                // Vertical Glass Refraction Highlight Ribbon
                Positioned(
                  top: 4,
                  bottom: 4,
                  left: 3,
                  width: 3,
                  child: Container(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(999),
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Colors.white.withOpacity(selected ? 0.36 : 0.18),
                          Colors.white.withOpacity(0.0),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _FrostedRefundBar extends StatelessWidget {
  final double heightFactor;
  final bool isDark;

  const _FrostedRefundBar({required this.heightFactor, required this.isDark});

  @override
  Widget build(BuildContext context) {
    return FractionallySizedBox(
      heightFactor: heightFactor,
      alignment: Alignment.bottomCenter,
      child: Container(
        width: 8,
        decoration: BoxDecoration(
          borderRadius: const BorderRadius.vertical(
            top: Radius.circular(4),
            bottom: Radius.circular(2),
          ),
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              TalaColors.danger.withOpacity(isDark ? 0.65 : 0.75),
              TalaColors.danger.withOpacity(0.18),
            ],
          ),
          border: Border.all(color: TalaColors.danger.withOpacity(0.8), width: 0.9),
        ),
      ),
    );
  }
}

class _FrostedGlassProgressBar extends StatelessWidget {
  final double value;
  final bool isDark;
  final bool primaryLeader;

  const _FrostedGlassProgressBar({
    required this.value,
    required this.isDark,
    required this.primaryLeader,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 11,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        color: isDark ? Colors.white.withOpacity(0.06) : Colors.black.withOpacity(0.06),
        border: Border.all(
          color: isDark ? Colors.white.withOpacity(0.08) : TalaColors.lightBorder,
          width: 0.7,
        ),
      ),
      child: FractionallySizedBox(
        alignment: AlignmentDirectional.centerStart,
        widthFactor: value,
        child: Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(999),
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: primaryLeader
                  ? const [Color(0xCCFBEAC0), Color(0xB8D8B474), Color(0x99A9803E)]
                  : const [Color(0x99EAD298), Color(0x88C69F58), Color(0x66967130)],
            ),
            border: Border.all(
              color: const Color(0xCCF5E1AD),
              width: 0.8,
            ),
            boxShadow: [
              BoxShadow(
                color: TalaColors.goldPrimary.withOpacity(primaryLeader ? 0.34 : 0.16),
                blurRadius: 10,
                offset: const Offset(0, 2),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LegendGem extends StatelessWidget {
  final Color color;
  final String label;
  final Color muted;

  const _LegendGem({
    required this.color,
    required this.label,
    required this.muted,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(3.5),
            color: color.withOpacity(0.45),
            border: Border.all(color: color, width: 1.1),
          ),
        ),
        const SizedBox(width: 6),
        Text(
          label,
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: muted),
        ),
      ],
    );
  }
}
