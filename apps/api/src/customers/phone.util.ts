const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic / Persian numerals into ASCII digits for uniform lookup & phone parsing. */
export function toAsciiDigits(input: string): string {
  return (input ?? '').replace(/[٠-٩۰-۹]/g, (ch) => {
    const idx1 = ARABIC_INDIC.indexOf(ch);
    if (idx1 >= 0) return String(idx1);
    const idx2 = EASTERN_ARABIC.indexOf(ch);
    return idx2 >= 0 ? String(idx2) : ch;
  });
}

/**
 * Normalizes a phone number to "+<digits>" (international format).
 * Local numbers (leading 0, or up to 10 digits) get the default country code (Egypt = 20).
 * Returns null when the number is not plausible (8-15 digits).
 */
export function normalizePhone(raw: string, defaultCountryCode = '20'): string | null {
  const trimmed = toAsciiDigits(raw ?? '').trim();
  if (!trimmed) return null;
  let digits = trimmed.replace(/\D/g, '');
  const explicitIntl = trimmed.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!explicitIntl) {
    if (digits.startsWith('0')) digits = defaultCountryCode + digits.slice(1);
    else if (digits.length <= 10) digits = defaultCountryCode + digits;
  }
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
}

/** Stored-format candidates for duplicate detection (legacy rows may lack the "+"). */
export function phoneLookupCandidates(normalized: string): string[] {
  return [normalized, normalized.replace(/^\+/, '')];
}

/**
 * Search-term candidates so typing "0101234", "٠١٠١٢٣٤", "101234", or "+20101234"
 * finds phones stored in any format (E.164 "+2010..." or local "010...").
 */
export function buildPhoneSearchTerms(rawQuery: string): string[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const ascii = toAsciiDigits(trimmed);
  const terms = new Set<string>([trimmed, ascii]);
  const digits = ascii.replace(/\D/g, '');
  if (digits.length >= 3) {
    terms.add(digits);
    const noLeadingZeros = digits.replace(/^0+/, '');
    if (noLeadingZeros.length >= 3) terms.add(noLeadingZeros);
  }
  const normalized = normalizePhone(ascii);
  if (normalized) {
    terms.add(normalized);
    terms.add(normalized.replace(/^\+/, ''));
  }
  return Array.from(terms);
}
