import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';

http.Client createPlatformHttpClient({bool allowSelfSignedCerts = true}) {
  final ioHttp = HttpClient()
    ..connectionTimeout = const Duration(seconds: 5);
  if (allowSelfSignedCerts) {
    ioHttp.badCertificateCallback = (_, __, ___) => true;
  }
  return IOClient(ioHttp);
}
