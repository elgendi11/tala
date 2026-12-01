import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../core/state/app_controller.dart';
import '../../core/theme/tala_theme.dart';

class InventoryTab extends StatefulWidget {
  final AppController controller;
  const InventoryTab({super.key, required this.controller});

  @override
  State<InventoryTab> createState() => _InventoryTabState();
}

class _InventoryTabState extends State<InventoryTab> {
  final _searchCtrl = TextEditingController();
  String _filter = 'all';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  String _formatRemaining(String? endsAtIso, bool ar) {
    if (endsAtIso == null) return '';
    final ends = DateTime.tryParse(endsAtIso)?.toLocal();
    if (ends == null) return '';
    final diff = ends.difference(DateTime.now());
    if (diff.isNegative) return ar ? 'منتهي' : 'Expired';
    if (diff.inDays >= 1) {
      return ar ? 'متبقي ${diff.inDays} يوم' : '${diff.inDays}d left';
    }
    final hrs = diff.inHours.clamp(1, 24);
    return ar ? 'متبقي $hrs ساعة' : '${hrs}h left';
  }

  void _openOfferSheet(BuildContext context, Map<String, dynamic> row) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final variant = (row['variant'] as Map?) ?? {};
    final prod = (variant['product'] as Map?) ?? {};
    final prodName = (ar ? prod['nameAr'] : prod['name'])?.toString() ?? '';
    final sku = (variant['sku'] ?? '').toString();
    final variantId = (row['variantId'] ?? '').toString();
    final originalPrice = ((row['originalPrice'] ?? row['sellingPrice'] ?? 0) as num).toDouble();
    final activeOffer = row['activeOffer'] as Map?;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: isDark ? const Color(0xFF131319) : const Color(0xFFFFFFFF),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => _OwnerOfferSheet(
        controller: c,
        variantId: variantId,
        sku: sku,
        productName: prodName,
        originalPrice: originalPrice,
        activeOffer: activeOffer != null ? Map<String, dynamic>.from(activeOffer) : null,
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

    final filtered = c.inventoryItems.where((row) {
      final qty = (row['quantity'] ?? 0) as num;
      final isLow = row['isLowStock'] == true;
      final hasOffer = row['activeOffer'] != null;
      if (_filter == 'offers') return hasOffer;
      if (_filter == 'low') return qty > 0 && isLow;
      if (_filter == 'out') return qty <= 0;
      return true;
    }).toList();

    final offersCount = c.inventoryItems.where((r) => r['activeOffer'] != null).length;

    return RefreshIndicator(
      color: gold,
      onRefresh: () => c.refreshInventory(search: _searchCtrl.text),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
            child: Column(
              children: [
                TalaGlassCard(
                  goldAccent: true,
                  radius: 22,
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 15),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            ar ? 'إجمالي قيمة المخزون' : 'Total Inventory Value',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: muted,
                              shadows: talaEngravedShadows(isDark),
                            ),
                          ),
                          const SizedBox(height: 5),
                          Text(
                            c.formatMoney(c.inventoryTotalValuation),
                            style: TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: gold,
                              shadows: talaEngravedShadows(isDark, isGold: true),
                            ),
                          ),
                        ],
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          TalaStatusPill(
                            label: '${c.inventoryItems.length} SKU',
                            color: gold,
                          ),
                          if (offersCount > 0) ...[
                            const SizedBox(height: 6),
                            TalaStatusPill(
                              label: ar ? '$offersCount عروض نشطة' : '$offersCount Offers',
                              color: TalaColors.success,
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _searchCtrl,
                  onChanged: (v) => c.refreshInventory(search: v),
                  decoration: InputDecoration(
                    hintText: ar ? 'بحث باسم المنتج أو الكود (SKU)...' : 'Search product or SKU...',
                    prefixIcon: const Icon(Icons.search_rounded, size: 20),
                  ),
                ),
                const SizedBox(height: 12),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _FilterChip(
                        label: ar ? 'الكل' : 'All',
                        active: _filter == 'all',
                        onTap: () => setState(() => _filter = 'all'),
                      ),
                      const SizedBox(width: 8),
                      _FilterChip(
                        label: ar ? 'العروض ($offersCount)' : 'Offers ($offersCount)',
                        active: _filter == 'offers',
                        onTap: () => setState(() => _filter = 'offers'),
                      ),
                      const SizedBox(width: 8),
                      _FilterChip(
                        label: ar ? 'نواقص' : 'Low Stock',
                        active: _filter == 'low',
                        onTap: () => setState(() => _filter = 'low'),
                      ),
                      const SizedBox(width: 8),
                      _FilterChip(
                        label: ar ? 'نفد' : 'Out of Stock',
                        active: _filter == 'out',
                        onTap: () => setState(() => _filter = 'out'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: c.loadingInventory && c.inventoryItems.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : filtered.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 28),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _filter == 'offers'
                                    ? (ar
                                        ? 'لا توجد عروض نشطة حالياً — اختر أي منتج من "الكل" لعمل عرض عليه'
                                        : 'No active offers yet — pick any product from "All" to add an offer')
                                    : (ar
                                        ? 'لا توجد أصناف في هذا التصنيف'
                                        : 'No stock items in this filter'),
                                textAlign: TextAlign.center,
                                style: TextStyle(color: muted, fontSize: 13.5),
                              ),
                              const SizedBox(height: 14),
                              FilledButton(
                                onPressed: () {
                                  if (_filter != 'all') {
                                    setState(() => _filter = 'all');
                                  }
                                  c.refreshInventory(search: _searchCtrl.text);
                                },
                                style: FilledButton.styleFrom(
                                  backgroundColor: TalaColors.goldPrimary,
                                  foregroundColor: const Color(0xFF14110B),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                ),
                                child: Text(
                                  _filter == 'offers'
                                      ? (ar ? 'عرض كل المنتجات لعمل خصم' : 'Browse All Products')
                                      : (ar ? 'تحديث المنتجات' : 'Reload Products'),
                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 2, 16, 118),
                        itemCount: filtered.length,
                        itemBuilder: (_, idx) {
                          final row = filtered[idx];
                          final variant = (row['variant'] as Map?) ?? {};
                          final prod = (variant['product'] as Map?) ?? {};
                          final name = (ar ? prod['nameAr'] : prod['name'])?.toString() ?? '';
                          final sku = (variant['sku'] ?? '').toString();
                          final qty = (row['quantity'] ?? 0) as num;
                          final sellingPrice = ((row['sellingPrice'] ?? 0) as num).toDouble();
                          final originalPrice = ((row['originalPrice'] ?? sellingPrice) as num).toDouble();
                          final activeOffer = row['activeOffer'] as Map?;
                          final isLow = row['isLowStock'] == true;

                          final tone = qty <= 0
                              ? TalaColors.danger
                              : isLow
                                  ? TalaColors.warning
                                  : TalaColors.success;

                          return Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: TalaGlassCard(
                              radius: 20,
                              goldAccent: activeOffer != null,
                              padding: const EdgeInsets.all(15),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              name,
                                              style: TextStyle(
                                                fontSize: 14.5,
                                                fontWeight: FontWeight.w800,
                                                shadows: talaEngravedShadows(isDark),
                                              ),
                                            ),
                                            const SizedBox(height: 3),
                                            Text(
                                              sku,
                                              style: TextStyle(fontSize: 12, color: muted),
                                            ),
                                          ],
                                        ),
                                      ),
                                      TalaStatusPill(
                                        label: ar ? '$qty قطعة' : '$qty pcs',
                                        color: tone,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 12),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    crossAxisAlignment: CrossAxisAlignment.center,
                                    children: [
                                      // Price & Active Offer Info
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Text(
                                                  c.formatMoney(sellingPrice),
                                                  style: TextStyle(
                                                    fontSize: 15.5,
                                                    fontWeight: FontWeight.w800,
                                                    color: activeOffer != null ? gold : null,
                                                    shadows: talaEngravedShadows(
                                                      isDark,
                                                      isGold: activeOffer != null,
                                                    ),
                                                  ),
                                                ),
                                                if (activeOffer != null) ...[
                                                  const SizedBox(width: 8),
                                                  Text(
                                                    c.formatMoney(originalPrice),
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      color: muted,
                                                      decoration: TextDecoration.lineThrough,
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                            if (activeOffer != null) ...[
                                              const SizedBox(height: 4),
                                              Text(
                                                '${ar ? 'خصم' : 'OFF'} ${((activeOffer['discountPercent'] ?? 0) as num).round()}%  •  ${_formatRemaining(activeOffer['endsAt']?.toString(), ar)}',
                                                style: TextStyle(
                                                  fontSize: 11.5,
                                                  fontWeight: FontWeight.w700,
                                                  color: gold,
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ),

                                      // Owner-Only 3D Sculpted Luxury Offer Button
                                      if (c.isOwner)
                                        TalaPremiumButton(
                                          label: activeOffer != null
                                              ? (ar ? 'تعديل العرض' : 'Edit Offer')
                                              : (ar ? 'عمل عرض' : 'Add Offer'),
                                          icon: Icons.local_offer_rounded,
                                          goldFilled: activeOffer != null,
                                          height: 38,
                                          radius: 14,
                                          onTap: () => _openOfferSheet(context, row),
                                        ),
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

class _OwnerOfferSheet extends StatefulWidget {
  final AppController controller;
  final String variantId;
  final String sku;
  final String productName;
  final double originalPrice;
  final Map<String, dynamic>? activeOffer;

  const _OwnerOfferSheet({
    required this.controller,
    required this.variantId,
    required this.sku,
    required this.productName,
    required this.originalPrice,
    this.activeOffer,
  });

  @override
  State<_OwnerOfferSheet> createState() => _OwnerOfferSheetState();
}

class _OwnerOfferSheetState extends State<_OwnerOfferSheet> {
  bool _byPercent = true;
  late final TextEditingController _percentCtrl;
  late final TextEditingController _priceCtrl;
  late final TextEditingController _titleCtrl;
  int _durationHours = 72; // Default 3 days
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final existingPct = widget.activeOffer?['discountPercent'];
    final existingPrice = widget.activeOffer?['offerPrice'];
    _percentCtrl = TextEditingController(
      text: existingPct != null ? '${(existingPct as num).round()}' : '15',
    );
    _priceCtrl = TextEditingController(
      text: existingPrice != null
          ? (existingPrice as num).toDouble().toStringAsFixed(2)
          : (widget.originalPrice * 0.85).toStringAsFixed(2),
    );
    _titleCtrl = TextEditingController(
      text: widget.activeOffer?['title']?.toString() ?? '',
    );
  }

  @override
  void dispose() {
    _percentCtrl.dispose();
    _priceCtrl.dispose();
    _titleCtrl.dispose();
    super.dispose();
  }

  double get _previewPrice {
    if (_byPercent) {
      final pct = (double.tryParse(_percentCtrl.text) ?? 0).clamp(0.0, 95.0);
      return widget.originalPrice * (1 - pct / 100);
    }
    return double.tryParse(_priceCtrl.text) ?? widget.originalPrice;
  }

  Future<void> _submitOffer() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });

    final pct = double.tryParse(_percentCtrl.text);
    final price = double.tryParse(_priceCtrl.text);

    final err = await widget.controller.applyProductOffer(
      variantId: widget.variantId,
      discountPercent: _byPercent ? pct : null,
      offerPrice: _byPercent ? null : price,
      durationHours: _durationHours,
      title: _titleCtrl.text,
    );

    if (!mounted) return;
    if (err != null) {
      setState(() {
        _saving = false;
        _error = err;
      });
    } else {
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            widget.controller.isArabic
                ? 'تم تفعيل العرض ومزامنة السعر مع نظام الويب والكاشير'
                : 'Offer applied & synced with Web App & POS',
          ),
        ),
      );
    }
  }

  Future<void> _endOffer() async {
    final offerId = widget.activeOffer?['id']?.toString();
    if (offerId == null || _saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    final err = await widget.controller.endProductOffer(offerId);
    if (!mounted) return;
    if (err != null) {
      setState(() {
        _saving = false;
        _error = err;
      });
    } else {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final ar = c.isArabic;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final muted = isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted;
    final gold = isDark ? TalaColors.goldPrimary : TalaColors.goldLightAccent;

    final durations = <(int, String, String)>[
      (24, '24 ساعة', '24 Hours'),
      (72, '3 أيام', '3 Days'),
      (168, 'أسبوع', '7 Days'),
      (336, 'أسبوعين', '14 Days'),
      (720, 'شهر', '30 Days'),
    ];

    final endsPreview = DateFormat('dd/MM • HH:mm')
        .format(DateTime.now().add(Duration(hours: _durationHours)));

    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        14,
        20,
        MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 42,
                height: 4,
                decoration: BoxDecoration(
                  color: muted.withOpacity(0.35),
                  borderRadius: BorderRadius.circular(999),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              ar ? 'إدارة عرض وخصم المنتج' : 'Product Offer & Discount',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w800,
                color: gold,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              '${widget.productName}  •  ${widget.sku}',
              style: TextStyle(fontSize: 12.5, color: muted),
            ),
            const SizedBox(height: 14),

            if (_error != null) ...[
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: TalaColors.danger.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: TalaColors.danger.withOpacity(0.4)),
                ),
                child: Text(
                  _error!,
                  style: const TextStyle(color: TalaColors.danger, fontSize: 12.5),
                ),
              ),
              const SizedBox(height: 12),
            ],

            // Live Price Preview Strip
            TalaGlassCard(
              goldAccent: true,
              radius: 16,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        ar ? 'السعر الأصلي' : 'Regular Price',
                        style: TextStyle(fontSize: 11.5, color: muted),
                      ),
                      Text(
                        c.formatMoney(widget.originalPrice),
                        style: TextStyle(
                          fontSize: 14,
                          color: muted,
                          decoration: TextDecoration.lineThrough,
                        ),
                      ),
                    ],
                  ),
                  Icon(Icons.arrow_forward_rounded, color: gold, size: 18),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        ar ? 'السعر بعد العرض' : 'Offer Price',
                        style: TextStyle(fontSize: 11.5, color: gold, fontWeight: FontWeight.w700),
                      ),
                      Text(
                        c.formatMoney(_previewPrice),
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: gold,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),

            // Mode Toggle: Percent vs Fixed Price
            Row(
              children: [
                Expanded(
                  child: _FilterChip(
                    label: ar ? 'نسبة خصم (%)' : 'Discount (%)',
                    active: _byPercent,
                    onTap: () => setState(() => _byPercent = true),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _FilterChip(
                    label: ar ? 'سعر عرض مباشر' : 'Custom Price',
                    active: !_byPercent,
                    onTap: () => setState(() => _byPercent = false),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            if (_byPercent) ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [5, 10, 15, 20, 25, 30].map((p) {
                  final selected = _percentCtrl.text == '$p';
                  return _FilterChip(
                    label: '$p%',
                    active: selected,
                    onTap: () => setState(() => _percentCtrl.text = '$p'),
                  );
                }).toList(),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _percentCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: ar ? 'نسبة الخصم (%)' : 'Discount Percentage (%)',
                ),
              ),
            ] else ...[
              TextField(
                controller: _priceCtrl,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  labelText: ar ? 'سعر البيع الجديد في العرض (ج.م)' : 'Promotional Price (EGP)',
                ),
              ),
            ],
            const SizedBox(height: 14),

            // Duration Selector
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  ar ? 'مدة العرض' : 'Offer Duration',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                ),
                Text(
                  '${ar ? 'ينتهي:' : 'Ends:'} $endsPreview',
                  style: TextStyle(fontSize: 11.5, color: muted),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: durations.map((d) {
                return _FilterChip(
                  label: ar ? d.$2 : d.$3,
                  active: _durationHours == d.$1,
                  onTap: () => setState(() => _durationHours = d.$1),
                );
              }).toList(),
            ),
            const SizedBox(height: 12),

            TextField(
              controller: _titleCtrl,
              decoration: InputDecoration(
                labelText: ar ? 'اسم العرض (اختياري — مثال: عرض الجمعة)' : 'Offer Title (Optional)',
              ),
            ),
            const SizedBox(height: 18),

            // Apply CTA
            Container(
              height: 52,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFFF0D79D), Color(0xFFD4AF67), Color(0xFFB3873B)],
                ),
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(
                    color: TalaColors.goldPrimary.withOpacity(0.32),
                    blurRadius: 16,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: _saving ? null : _submitOffer,
                  child: Center(
                    child: _saving
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.2,
                              color: Color(0xFF14110B),
                            ),
                          )
                        : Text(
                            ar ? 'تطبيق العرض الآن' : 'Apply Offer Now',
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF14110B),
                            ),
                          ),
                  ),
                ),
              ),
            ),

            if (widget.activeOffer != null) ...[
              const SizedBox(height: 10),
              TextButton(
                onPressed: _saving ? null : _endOffer,
                child: Text(
                  ar ? 'إنهاء العرض والعودة للسعر الأصلي' : 'End Offer & Restore Regular Price',
                  style: const TextStyle(
                    color: TalaColors.danger,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _FilterChip({
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(1.1),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          gradient: active
              ? const LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0xFFFFF5D4), Color(0xFFD4AF67), Color(0xFF8C6520)],
                )
              : LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: isDark
                      ? const [Color(0x33FFFFFF), Color(0x14D8B474)]
                      : const [Color(0xFFFFFFFF), Color(0x44C7A972)],
                ),
          boxShadow: [
            BoxShadow(
              color: active
                  ? TalaColors.goldPrimary.withOpacity(0.32)
                  : Colors.black.withOpacity(isDark ? 0.35 : 0.06),
              blurRadius: active ? 12 : 8,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 8),
          decoration: BoxDecoration(
            gradient: active
                ? const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color(0xFFF3DDA4), Color(0xFFD6B26B), Color(0xFFB3873B)],
                  )
                : LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: isDark
                        ? const [Color(0xFF202028), Color(0xFF14141A)]
                        : const [Color(0xFFFFFFFF), Color(0xFFF3ECE0)],
                  ),
            borderRadius: BorderRadius.circular(999),
          ),
          child: Text(
            label,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: active ? FontWeight.w800 : FontWeight.w700,
              color: active
                  ? const Color(0xFF14110B)
                  : (isDark ? TalaColors.darkTextMuted : TalaColors.lightTextMuted),
            ),
          ),
        ),
      ),
    );
  }
}
