import 'package:http/http.dart' as http;

http.Client createPlatformHttpClient({bool allowSelfSignedCerts = true}) {
  return http.Client();
}
