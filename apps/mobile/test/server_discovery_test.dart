import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:tala_owner_mobile/core/services/server_discovery_io.dart';

void main() {
  test('normalizeServerUrl adds https scheme and trims trailing slashes', () {
    expect(normalizeServerUrl('  10.10.3.120:8443/// '), 'https://10.10.3.120:8443');
    expect(normalizeServerUrl('https://erp.tala.store/'), 'https://erp.tala.store');
    expect(normalizeServerUrl(''), '');
  });

  test('probeServerHealth accepts matching tala-api health response and rejects impostors', () async {
    final talaServer = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    talaServer.listen((req) async {
      if (req.uri.path == '/api/v1/health') {
        req.response.statusCode = 200;
        req.response.headers.contentType = ContentType.json;
        req.response.write(jsonEncode({'status': 'ok', 'service': 'tala-api'}));
      } else {
        req.response.statusCode = 404;
      }
      await req.response.close();
    });

    final otherServer = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    otherServer.listen((req) async {
      req.response.statusCode = 200;
      req.response.headers.contentType = ContentType.json;
      req.response.write(jsonEncode({'status': 'ok', 'service': 'other-router'}));
      await req.response.close();
    });

    try {
      expect(
        await probeServerHealth('http://127.0.0.1:${talaServer.port}'),
        isTrue,
      );
      expect(
        await probeServerHealth('http://127.0.0.1:${otherServer.port}'),
        isFalse,
      );
      expect(
        await probeServerHealth(
          'http://127.0.0.1:65432',
          timeout: const Duration(milliseconds: 500),
        ),
        isFalse,
      );
    } finally {
      await talaServer.close(force: true);
      await otherServer.close(force: true);
    }
  });
}
