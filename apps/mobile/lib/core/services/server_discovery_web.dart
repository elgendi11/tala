String normalizeServerUrl(String raw) {
  var clean = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (clean.isEmpty) return '';
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = 'https://$clean';
  }
  return clean;
}

Future<bool> probeServerHealth(
  String rawUrl, {
  Duration timeout = const Duration(milliseconds: 2200),
}) async {
  final clean = normalizeServerUrl(rawUrl);
  return clean.isNotEmpty;
}

Future<String?> discoverReachableServer({
  required String currentUrl,
  List<String> savedUrls = const [],
  List<String> builtinCandidates = const [],
}) async {
  return Uri.base.origin;
}
