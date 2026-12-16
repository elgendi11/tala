import 'package:flutter_test/flutter_test.dart';
import 'package:tala_owner_mobile/core/state/app_controller.dart';
import 'package:tala_owner_mobile/core/utils/number_parser.dart';

void main() {
  test('parseLocalizedDouble handles Arabic-Indic, Persian digits, and decimal separators', () {
    expect(parseLocalizedDouble('250'), 250.0);
    expect(parseLocalizedDouble('٢٥٠'), 250.0);
    expect(parseLocalizedDouble('٢٥٠٫٧٥'), 250.75);
    expect(parseLocalizedDouble('٢٥٠،٥'), 250.5);
    expect(parseLocalizedDouble('150,5'), 150.5);
    expect(parseLocalizedDouble('1,250.50'), 1250.5);
    expect(parseLocalizedDouble('۱۲۳.۴۵'), 123.45);
    expect(parseLocalizedDouble('  '), isNull);
    expect(parseLocalizedDouble('abc'), isNull);
  });

  test('parseLocalizedInt parses localized integer strings cleanly', () {
    expect(parseLocalizedInt('5'), 5);
    expect(parseLocalizedInt('١٢'), 12);
    expect(parseLocalizedInt('5.0'), 5);
    expect(parseLocalizedInt('5.5'), isNull);
    expect(parseLocalizedInt(''), isNull);
  });

  test('AppController defaults to production server URL', () {
    expect(AppController.productionServerUrl, 'https://erp-talastore.shop');
    final controller = AppController();
    expect(controller.serverUrl, 'https://erp-talastore.shop');
  });
}
