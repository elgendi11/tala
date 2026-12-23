import 'dart:async';
import 'dart:convert';
import 'dart:io';

String normalizeServerUrl(String raw) {
  var clean = raw.trim().replaceAll(RegExp(r'/+$'), '');
  if (clean.isEmpty) return '';
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = 'https://$clean';
  }
  return clean;
}

Uri _healthUri(String cleanUrl) {
  final prefix = cleanUrl.endsWith('/api') ? cleanUrl : '$cleanUrl/api';
  return Uri.parse('$prefix/v1/health');
}

/// Verifies that [rawUrl] reaches a healthy TALA ERP API instance specifically.
Future<bool> probeServerHealth(
  String rawUrl, {
  Duration timeout = const Duration(milliseconds: 2400),
}) async {
  final clean = normalizeServerUrl(rawUrl);
  if (clean.isEmpty) return false;

  final client = HttpClient()
    ..connectionTimeout = timeout
    ..badCertificateCallback = (_, __, ___) => true;

  try {
    final req = await client.getUrl(_healthUri(clean)).timeout(timeout);
    req.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final res = await req.close().timeout(timeout);
    if (res.statusCode != 200) return false;
    final body = await utf8.decodeStream(res).timeout(timeout);
    final decoded = jsonDecode(body);
    return decoded is Map &&
        decoded['status'] == 'ok' &&
        decoded['service'] == 'tala-api';
  } catch (_) {
    return false;
  } finally {
    client.close(force: true);
  }
}

bool _isPrivateLanIpv4(String ip) {
  final parts = ip.split('.');
  if (parts.length != 4) return false;
  final a = int.tryParse(parts[0]) ?? -1;
  final b = int.tryParse(parts[1]) ?? -1;
  if (a == 10) return true;
  if (a == 192 && b == 168) return true;
  if (a == 172 && b >= 16 && b <= 31) return true;
  return false;
}

Future<String?> _probeFirstHealthy(List<String> urls, Duration timeout) async {
  final unique = <String>[];
  final seen = <String>{};
  for (final raw in urls) {
    final norm = normalizeServerUrl(raw);
    final lower = norm.toLowerCase();
    if (norm.isEmpty || lower.contains('10.0.2.2') || lower.contains('trycloudflare.com')) {
      continue;
    }
    if (seen.add(norm)) unique.add(norm);
  }
  if (unique.isEmpty) return null;

  final completer = Completer<String?>();
  var remaining = unique.length;

  for (final candidate in unique) {
    probeServerHealth(candidate, timeout: timeout).then((ok) {
      if (ok && !completer.isCompleted) {
        completer.complete(candidate);
      } else {
        remaining -= 1;
        if (remaining == 0 && !completer.isCompleted) {
          completer.complete(null);
        }
      }
    }).catchError((_) {
      remaining -= 1;
      if (remaining == 0 && !completer.isCompleted) {
        completer.complete(null);
      }
    });
  }

  return completer.future;
}

Future<bool> _canConnectTcpPort(String host, int port, Duration timeout) async {
  try {
    final socket = await Socket.connect(host, port, timeout: timeout);
    socket.destroy();
    return true;
  } catch (_) {
    return false;
  }
}

/// Scans active private LAN /24 subnets on port 8443 for a live TALA ERP proxy.
Future<String?> _scanLanSubnets() async {
  List<NetworkInterface> interfaces;
  try {
    interfaces = await NetworkInterface.list(
      type: InternetAddressType.IPv4,
      includeLoopback: false,
    );
  } catch (_) {
    return null;
  }

  final prefixes = <String>{};
  final selfIps = <String>{};

  for (final iface in interfaces) {
    for (final addr in iface.addresses) {
      final ip = addr.address;
      if (!_isPrivateLanIpv4(ip)) continue;
      selfIps.add(ip);
      final parts = ip.split('.');
      prefixes.add('${parts[0]}.${parts[1]}.${parts[2]}');
    }
  }

  if (prefixes.isEmpty) return null;

  const port = 8443;
  const tcpTimeout = Duration(milliseconds: 450);
  const batchSize = 85;

  for (final prefix in prefixes.take(3)) {
    final hosts = <String>[];
    for (var i = 1; i <= 254; i++) {
      final ip = '$prefix.$i';
      if (!selfIps.contains(ip)) hosts.add(ip);
    }

    for (var offset = 0; offset < hosts.length; offset += batchSize) {
      final batch = hosts.skip(offset).take(batchSize).toList();
      final openHosts = <String>[];

      await Future.wait(
        batch.map((ip) async {
          if (await _canConnectTcpPort(ip, port, tcpTimeout)) {
            openHosts.add(ip);
          }
        }),
      );

      for (final ip in openHosts) {
        final candidate = 'https://$ip:$port';
        if (await probeServerHealth(candidate, timeout: const Duration(milliseconds: 2200))) {
          return candidate;
        }
      }
    }
  }

  return null;
}

/// Finds a reachable TALA server: checks saved/known hosts first, then scans local Wi-Fi subnets.
Future<String?> discoverReachableServer({
  required String currentUrl,
  List<String> savedUrls = const [],
  List<String> builtinCandidates = const [],
}) async {
  final quickHit = await _probeFirstHealthy(
    [currentUrl, ...savedUrls, ...builtinCandidates],
    const Duration(milliseconds: 2200),
  );
  if (quickHit != null) return quickHit;

  return _scanLanSubnets();
}
