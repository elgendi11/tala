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

  double _toDouble(dynamic value) {
    if (value is num) return value.toDouble();
    return double.tryParse('${value ?? 0}') ?? 0.0;
  }

  double _round2(double value) => (value * 100).roundToDouble() / 100;

  double _returnedTotal(Map<String, dynamic> inv) {
    if (inv['returnedTotal'] != null) {
      return _round2(_toDouble(inv['returnedTotal']));
    }
    final returns = inv['returns'] as List? ?? [];
    double sum = 0;
    for (final ret in returns) {
      if (ret is Map) {
        sum += _toDouble(ret['refundTotal']);
      }
    }
    return _round2(sum);
  }

  double _netGrandTotal(
    Map<String, dynamic> inv,
    double grandTotal,
    double returnedTotal,
  ) {
    if (inv['netGrandTotal'] != null) {
      return _round2(_toDouble(inv['netGrandTotal']));
    }
    final diff = _round2(grandTotal - returnedTotal);
    return diff < 0 ? 0.0 : diff;
  }

  int _returnedQtyForItem(
    Map<String, dynamic> inv,
    Map<String, dynamic> item,
  ) {
    final itemReturnItems = item['returnItems'];
    if (itemReturnItems is List) {
      int sum = 0;
      for (final ri in itemReturnItems) {
        if (ri is Map) {
          sum += _toDouble(ri['quantity']).toInt();
        }
      }
      return sum;
    }
    final itemId = item['id']?.toString();
    if (itemId == null || itemId.isEmpty) return 0;
    final returns = inv['returns'] as List? ?? [];
    int sum = 0;
    for (final ret in returns) {
      if (ret is Map) {
        final retItems = ret['items'] as List? ?? [];
        for (final ri in retItems) {
          if (ri is Map && ri['salesInvoiceItemId']?.toString() == itemId) {
            sum += _toDouble(ri['quantity']).toInt();
          }
        }
      }
    }
    return sum;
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
    final grandTotal = _round2(_toDouble(inv['grandTotal']));
    final returnedTotal = _returnedTotal(inv);
    final netGrandTotal = _netGrandTotal(inv, grandTotal, returnedTotal);
    final hasReturns = returnedTotal > 0;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: isDark ? TalaColors.darkSurface : TalaColors.lightSurface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetCtx) => SafeArea(
        top: false,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.of(sheetCtx).size.height * 0.85,
          ),
          child: SingleChildScrollView(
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
                  final lineTotal = _toDouble(item['lineTotal']);
                  final returnedQty = _returnedQtyForItem(inv, item);
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '$name × $qty',
                                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                              ),
                              if (returnedQty > 0) ...[
                                const SizedBox(height: 2),
                                Text(
                                  ar ? 'مرتجع × $returnedQty' : 'Returned × $returnedQty',
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w700,
                                    color: TalaColors.danger,
                                  ),
                                ),
                              ],
                            ],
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
                if (hasReturns) ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ar ? 'الإجمالي الأصلي' : 'Original Total',
                        style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: muted),
                      ),
                      Text(
                        c.formatMoney(grandTotal),
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: muted,
                          decoration: TextDecoration.lineThrough,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ar ? 'مرتجعات الفاتورة' : 'Returned',
                        style: const TextStyle(
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          color: TalaColors.danger,
                        ),
                      ),
                      Text(
                        '-${c.formatMoney(returnedTotal)}',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: TalaColors.danger,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ar ? 'الصافي بعد المرتجع' : 'Net After Return',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                      ),
                      Text(
                        c.formatMoney(netGrandTotal),
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: gold),
                      ),
                    ],
                  ),
                ] else
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ar ? 'الإجمالي النهائي' : 'Grand Total',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                      ),
                      Text(
                        c.formatMoney(grandTotal),
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: gold),
                      ),
                    ],
                  ),
              ],
            ),
          ),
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
                          final grandTotal = _round2(_toDouble(inv['grandTotal']));
                          final returnedTotal = _returnedTotal(inv);
                          final netGrandTotal = _netGrandTotal(inv, grandTotal, returnedTotal);
                          final hasReturns = returnedTotal > 0;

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
                                      if (hasReturns) ...[
                                        Text(
                                          c.formatMoney(grandTotal),
                                          style: TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w600,
                                            color: muted,
                                            decoration: TextDecoration.lineThrough,
                                          ),
                                        ),
                                        const SizedBox(height: 1),
                                        Text(
                                          ar
                                              ? 'مرتجع: -${c.formatMoney(returnedTotal)}'
                                              : 'Returned: -${c.formatMoney(returnedTotal)}',
                                          style: const TextStyle(
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                            color: TalaColors.danger,
                                          ),
                                        ),
                                        const SizedBox(height: 1),
                                        Text(
                                          ar
                                              ? 'الصافي: ${c.formatMoney(netGrandTotal)}'
                                              : 'Net: ${c.formatMoney(netGrandTotal)}',
                                          style: TextStyle(
                                            fontSize: 14,
                                            fontWeight: FontWeight.w800,
                                            color: gold,
                                          ),
                                        ),
                                      ] else
                                        Text(
                                          c.formatMoney(grandTotal),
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
