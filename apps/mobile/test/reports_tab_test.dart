import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tala_owner_mobile/core/state/app_controller.dart';
import 'package:tala_owner_mobile/core/theme/tala_theme.dart';
import 'package:tala_owner_mobile/features/reports/reports_tab.dart';

void main() {
  testWidgets('ReportsTab renders frosted glass chart, categories, and top products cleanly',
      (WidgetTester tester) async {
    final controller = AppController()
      ..initialized = true
      ..isArabic = false
      ..dashboard = {
        'kpis': {
          'netSales': {'value': 22100},
        },
        'salesPerformance': {
          'averageInvoiceValue': {'value': 4420},
          'returnRatePct': 2.5,
          'returnsCount': 1,
          'trend': [
            {'period': '2026-11-26', 'invoicesCount': 1, 'netSales': 200, 'refundsTotal': 0},
            {'period': '2026-11-29', 'invoicesCount': 2, 'netSales': 2400, 'refundsTotal': 150},
            {'period': '2026-11-30', 'invoicesCount': 4, 'netSales': 19500, 'refundsTotal': 0},
          ],
          'byCategory': [
            {'key': 'c1', 'label': 'Bracelets', 'labelAr': 'أساور', 'netSales': 19500, 'unitsSold': 14},
            {'key': 'c2', 'label': 'Necklaces', 'labelAr': 'قلائد', 'netSales': 2600, 'unitsSold': 3},
          ],
          'bestSellingProducts': [
            {
              'key': 'p1',
              'label': 'Royal Gold Cuff',
              'labelAr': 'سوار ذهب ملكي',
              'unitsSold': 8,
              'netSales': 14400,
              'grossMarginPct': 42,
            },
          ],
        },
      };

    await tester.pumpWidget(
      MaterialApp(
        theme: TalaTheme.dark(false),
        home: Scaffold(body: ReportsTab(controller: controller)),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Sales Performance Trend'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Sales by Category'), 220);
    expect(find.text('Sales by Category'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Bracelets'), 220);
    expect(find.text('Bracelets'), findsOneWidget);
    expect(find.text('88.2%'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Royal Gold Cuff'), 220);
    expect(find.text('Best-Selling Pieces'), findsOneWidget);
    expect(find.text('Royal Gold Cuff'), findsOneWidget);
  });
}
