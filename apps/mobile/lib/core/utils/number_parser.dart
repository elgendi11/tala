/// Helpers for normalizing and parsing localized numeric input (Arabic-Indic,
/// Persian/Urdu digits, Arabic decimal/comma separators) cleanly for API DTOs.
String normalizeNumericInput(String raw) {
  var value = raw.trim();
  if (value.isEmpty) return '';

  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const easternArabic = '۰۱۲۳۴۵۶۷۸۹';

  final buf = StringBuffer();
  for (var i = 0; i < value.length; i++) {
    final ch = value[i];
    final aiIdx = arabicIndic.indexOf(ch);
    if (aiIdx != -1) {
      buf.write(aiIdx);
      continue;
    }
    final eaIdx = easternArabic.indexOf(ch);
    if (eaIdx != -1) {
      buf.write(eaIdx);
      continue;
    }
    if (ch == '٫') {
      // Arabic decimal separator (U+066B)
      buf.write('.');
      continue;
    }
    if (ch == '٬' || ch == ' ') {
      // Arabic thousands separator (U+066C) or spaces
      continue;
    }
    buf.write(ch);
  }

  var normalized = buf.toString();
  final hasDot = normalized.contains('.');
  final hasComma = normalized.contains(',') || normalized.contains('،');
  if (hasDot && hasComma) {
    // Treat commas as thousands separators when a decimal point is present.
    normalized = normalized.replaceAll(',', '').replaceAll('،', '');
  } else if (hasComma) {
    // Treat single/decimal comma as decimal point.
    normalized = normalized.replaceAll('،', '.').replaceAll(',', '.');
  }
  return normalized;
}

double? parseLocalizedDouble(String raw) {
  final normalized = normalizeNumericInput(raw);
  if (normalized.isEmpty) return null;
  return double.tryParse(normalized);
}

int? parseLocalizedInt(String raw) {
  final normalized = normalizeNumericInput(raw);
  if (normalized.isEmpty) return null;
  final direct = int.tryParse(normalized);
  if (direct != null) return direct;
  final asDouble = double.tryParse(normalized);
  if (asDouble != null && asDouble == asDouble.roundToDouble()) {
    return asDouble.toInt();
  }
  return null;
}

double parseDynamicDouble(dynamic value, {double fallback = 0.0}) {
  if (value is num) return value.toDouble();
  if (value is String) {
    return parseLocalizedDouble(value) ?? fallback;
  }
  return fallback;
}

double roundMoney2(double value) => (value * 100).roundToDouble() / 100;
