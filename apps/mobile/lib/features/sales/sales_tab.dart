import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';

class SalesTab extends StatefulWidget {
  final AppController controller;
  const SalesTab({super.key, required this.controller});

  @override
  State<SalesTab> createState() => _SalesTabState();
}

class _SalesTabState extends State<SalesTab> {
  final _searchCtrl = TextEditingController();

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  void _openDetails(BuildContext context, Map<String, dynamic> inv) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final items = (inv['items'] as List? ?? [])
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();

    showModalBottomSheet(
      context: context,
      backgroundColor: isDark ? TalaColors.darkSurface : TalaColors.lightSurface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: muted.withOpacity(0.4),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              (inv['invoiceNumber'] ?? '').toString(),
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: gold),
            ),
            const SizedBox(height: 12),
            ...items.map((item) {
              final variant = (item['variant'] as Map?) ?? {};
              final prod = (variant['product'] as Map?) ?? {};
              final rawName = ar ? prod['nameAr'] : prod['name'];
              final name = (rawName ?? variant['sku'] ?? 'Item').toString();
              final qty = item['quantity'] ?? 1;
              final lineTotal = num.tryParse('${item['lineTotal'] ?? 0}') ?? 0;
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        '$name × $qty',
                        style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                      ),
                    ),
                    Text(
                      c.formatMoney(lineTotal),
                      style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
              );
            }),
            const Divider(height: 22),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  ar ? 'الإجمالي النهائي' : 'Grand Total',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
                Text(
                  c.formatMoney(num.tryParse('${inv['grandTotal'] ?? 0}') ?? 0),
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: gold),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    return RefreshIndicator(
      color: gold,
      onRefresh: () => c.refreshInvoices(search: _searchCtrl.text),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 10),
            child: TextField(
              controller: _searchCtrl,
              onChanged: (v) => c.refreshInvoices(search: v),
              decoration: InputDecoration(
                hintText: ar ? 'بحث برقم الفاتورة أو العميل...' : 'Search invoice or client...',
                prefixIcon: const Icon(Icons.search_rounded, size: 20),
              ),
            ),
          ),
          Expanded(
            child: c.loadingInvoices && c.invoices.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : c.invoices.isEmpty
                    ? Center(
                        child: Text(
                          ar ? 'لا توجد فواتير مطابقة' : 'No matching invoices',
                          style: TextStyle(color: muted),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 108),
                        itemCount: c.invoices.length,
                        itemBuilder: (_, idx) {
                          final inv = c.invoices[idx];
                          final cust = inv['customer'] as Map?;
                          final custName = cust != null
                              ? (ar ? cust['nameAr'] : cust['name'])?.toString() ?? ''
                              : (ar ? 'عميل مباشر' : 'Walk-in');
                          final createdAt =
                              DateTime.tryParse((inv['createdAt'] ?? '').toString())?.toLocal();
                          final dateStr = createdAt != null
                              ? DateFormat('dd/MM • HH:mm').format(createdAt)
                              : '';
                          final status = (inv['status'] ?? 'COMPLETED').toString();
                          final color = status == 'COMPLETED'
                              ? TalaColors.success
                              : status == 'PARTIALLY_RETURNED'
                                  ? TalaColors.warning
                                  : TalaColors.danger;
                          final label = status == 'COMPLETED'
                              ? (ar ? 'مكتمل' : 'Completed')
                              : status == 'PARTIALLY_RETURNED'
                                  ? (ar ? 'مرتجع جزئي' : 'Partial Return')
                                  : (ar ? 'مرتجع' : 'Returned');

                          return Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: TalaGlassCard(
                              radius: 16,
                              padding: const EdgeInsets.all(14),
                              onTap: () => _openDetails(context, inv),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (inv['invoiceNumber'] ?? '').toString(),
                                          style: const TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          '$custName  •  $dateStr',
                                          style: TextStyle(fontSize: 12, color: muted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Column(
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      Text(
                                        c.formatMoney(num.tryParse('${inv['grandTotal'] ?? 0}') ?? 0),
                                        style: TextStyle(
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w800,
                                          color: gold,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      TalaStatusPill(label: label, color: color),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
