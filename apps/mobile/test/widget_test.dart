import 'package:flutter_test/flutter_test.dart';
import 'package:tala_owner_mobile/core/state/app_controller.dart';
import 'package:tala_owner_mobile/main.dart';

void main() {
  testWidgets('TalaOwnerApp renders cleanly', (WidgetTester tester) async {
    final controller = AppController()..initialized = true;
    await tester.pumpWidget(TalaOwnerApp(controller: controller));
    expect(find.byType(TalaOwnerApp), findsOneWidget);
  });
}
