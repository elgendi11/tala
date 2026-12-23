import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'http_client_web.dart' if (dart.library.io) 'http_client_io.dart';
import 'server_discovery.dart';

class TalaApiException implements Exception {
  final int statusCode;
  final String message;

  TalaApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

class TalaRealtimeEvent {
  final String id;
  final String type;
  final String title;
  final String titleAr;
  final String message;
  final String messageAr;
  final double? amount;
  final String? reference;
  final DateTime createdAt;
  final Map<String, dynamic>? meta;

  TalaRealtimeEvent({
    required this.id,
    required this.type,
    required this.title,
    required this.titleAr,
    required this.message,
    required this.messageAr,
    this.amount,
    this.reference,
    required this.createdAt,
    this.meta,
  });

  factory TalaRealtimeEvent.fromJson(Map<String, dynamic> json) {
    return TalaRealtimeEvent(
      id: (json['id'] ?? '').toString(),
      type: (json['type'] ?? 'EVENT').toString(),
      title: (json['title'] ?? '').toString(),
      titleAr: (json['titleAr'] ?? json['title'] ?? '').toString(),
      message: (json['message'] ?? '').toString(),
      messageAr: (json['messageAr'] ?? json['message'] ?? '').toString(),
      amount: json['amount'] != null ? (json['amount'] as num).toDouble() : null,
      reference: json['reference']?.toString(),
      createdAt: DateTime.tryParse((json['createdAt'] ?? '').toString()) ?? DateTime.now(),
      meta: json['meta'] is Map ? Map<String, dynamic>.from(json['meta'] as Map) : null,
    );
  }
}

class TalaApiService {
  String baseUrl;
  bool allowSelfSignedCerts;
  String? accessToken;
  String? refreshToken;
  void Function(String access, String refresh)? onTokensUpdated;
  void Function()? onSessionExpired;

  static const Duration _requestTimeout = Duration(seconds: 8);

  late http.Client _client;
  http.Client? _activeSseClient;
  bool _sseCancelled = false;
  Future<bool>? _refreshInFlight;

  Future<bool> checkHealth(String url) => probeServerHealth(url);

  TalaApiService({
    required this.baseUrl,
    this.allowSelfSignedCerts = true,
  }) {
    _client = _buildClient();
  }

  http.Client _buildClient() {
    return createPlatformHttpClient(allowSelfSignedCerts: allowSelfSignedCerts);
  }

  void configure({required String url, bool? allowSelfSigned}) {
    baseUrl = url.trim().replaceAll(RegExp(r'/+$'), '');
    if (allowSelfSigned != null) {
      allowSelfSignedCerts = allowSelfSigned;
      _client.close();
      _client = _buildClient();
    }
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final normalizedBase = baseUrl.replaceAll(RegExp(r'/+$'), '');
    final apiPrefix = normalizedBase.endsWith('/api') ? normalizedBase : '$normalizedBase/api';
    final uri = Uri.parse('$apiPrefix$path');
    return query == null ? uri : uri.replace(queryParameters: query);
  }

  Map<String, String> _headers({bool withAuth = true}) {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (withAuth && accessToken != null && accessToken!.isNotEmpty) {
      headers['Authorization'] = 'Bearer $accessToken';
    }
    return headers;
  }

  Future<Map<String, dynamic>> login(String email, String password) async {
    final res = await _client
        .post(
          _uri('/v1/auth/login'),
          headers: _headers(withAuth: false),
          body: jsonEncode({'email': email.trim(), 'password': password}),
        )
        .timeout(_requestTimeout);
    final data = _decodeJson(res);
    accessToken = data['accessToken']?.toString();
    refreshToken = data['refreshToken']?.toString();
    return data;
  }

  Future<bool> tryRefresh() {
    if (_refreshInFlight != null) return _refreshInFlight!;
    _refreshInFlight = _doRefresh().whenComplete(() {
      _refreshInFlight = null;
    });
    return _refreshInFlight!;
  }

  Future<bool> _doRefresh() async {
    if (refreshToken == null || refreshToken!.isEmpty) {
      onSessionExpired?.call();
      return false;
    }
    try {
      final res = await _client
          .post(
            _uri('/v1/auth/refresh'),
            headers: _headers(withAuth: false),
            body: jsonEncode({'refreshToken': refreshToken}),
          )
          .timeout(_requestTimeout);
      if (res.statusCode < 200 || res.statusCode >= 300) {
        onSessionExpired?.call();
        return false;
      }
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final nextAccess = data['accessToken']?.toString();
      final nextRefresh = data['refreshToken']?.toString();
      if (nextAccess == null || nextAccess.isEmpty) {
        onSessionExpired?.call();
        return false;
      }
      accessToken = nextAccess;
      if (nextRefresh != null && nextRefresh.isNotEmpty) {
        refreshToken = nextRefresh;
      }
      onTokensUpdated?.call(accessToken!, refreshToken ?? '');
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<dynamic> _get(String path, {Map<String, String>? query, bool retried = false}) async {
    final res = await _client.get(_uri(path, query), headers: _headers()).timeout(_requestTimeout);
    if (res.statusCode == 401 && !retried && await tryRefresh()) {
      return _get(path, query: query, retried: true);
    }
    return _decodeJson(res);
  }

  Future<dynamic> _post(String path, Map<String, dynamic> body, {bool retried = false}) async {
    final res = await _client
        .post(
          _uri(path),
          headers: _headers(),
          body: jsonEncode(body),
        )
        .timeout(_requestTimeout);
    if (res.statusCode == 401 && !retried && await tryRefresh()) {
      return _post(path, body, retried: true);
    }
    return _decodeJson(res);
  }

  Future<dynamic> _patch(String path, Map<String, dynamic> body, {bool retried = false}) async {
    final res = await _client
        .patch(
          _uri(path),
          headers: _headers(),
          body: jsonEncode(body),
        )
        .timeout(_requestTimeout);
    if (res.statusCode == 401 && !retried && await tryRefresh()) {
      return _patch(path, body, retried: true);
    }
    return _decodeJson(res);
  }

  Future<dynamic> _delete(String path, {bool retried = false}) async {
    final res = await _client
        .delete(
          _uri(path),
          headers: _headers(),
        )
        .timeout(_requestTimeout);
    if (res.statusCode == 401 && !retried && await tryRefresh()) {
      return _delete(path, retried: true);
    }
    return _decodeJson(res);
  }

  Future<Map<String, dynamic>> createOffer({
    required String variantId,
    double? discountPercent,
    double? offerPrice,
    required int durationHours,
    String? title,
  }) async {
    final payload = <String, dynamic>{
      'variantId': variantId,
      'durationHours': durationHours,
    };
    if (discountPercent != null) payload['discountPercent'] = discountPercent;
    if (offerPrice != null) payload['offerPrice'] = offerPrice;
    if (title != null && title.trim().isNotEmpty) payload['title'] = title.trim();
    final data = await _post('/v1/offers', payload);
    return Map<String, dynamic>.from(data as Map);
  }

  Future<void> endOffer(String offerId) async {
    await _patch('/v1/offers/$offerId/end', {});
  }

  static const Set<String> _updateProductAllowedKeys = {
    'name',
    'nameAr',
    'categoryId',
    'brandId',
    'gender',
    'description',
    'purchaseCost',
    'sellingPrice',
    'minSellingPrice',
    'reorderPoint',
    'taxRate',
    'isTaxable',
    'isActive',
    'imageUrl',
  };

  static const Set<String> _updateVariantAllowedKeys = {
    'sku',
    'barcode',
    'variantName',
    'variantNameAr',
    'color',
    'size',
    'material',
    'model',
    'purchaseCost',
    'sellingPrice',
    'minSellingPrice',
    'reorderPoint',
    'isActive',
    'imageUrl',
  };

  static const Set<String> _moneyKeys = {
    'purchaseCost',
    'sellingPrice',
    'minSellingPrice',
  };

  static const Set<String> _nonEmptyStringKeys = {
    'name',
    'nameAr',
    'sku',
    'barcode',
    'variantName',
    'variantNameAr',
  };

  Map<String, dynamic> _sanitizeDtoPayload(
    Map<String, dynamic> payload,
    Set<String> allowedKeys,
  ) {
    final sanitized = <String, dynamic>{};
    for (final entry in payload.entries) {
      final key = entry.key;
      final value = entry.value;
      if (!allowedKeys.contains(key) || value == null) continue;

      if (_moneyKeys.contains(key)) {
        final numVal = value is num ? value.toDouble() : double.tryParse('$value');
        if (numVal != null) {
          sanitized[key] = (numVal * 100).roundToDouble() / 100;
        }
        continue;
      }

      if (key == 'reorderPoint') {
        final intVal = value is num ? value.round() : int.tryParse('$value');
        if (intVal != null) {
          sanitized[key] = intVal;
        }
        continue;
      }

      if (_nonEmptyStringKeys.contains(key)) {
        final trimmed = value.toString().trim();
        if (trimmed.isNotEmpty) {
          sanitized[key] = trimmed;
        }
        continue;
      }

      sanitized[key] = value is String ? value.trim() : value;
    }
    return sanitized;
  }

  /// Fetch full product details (including variants and active offers).
  Future<Map<String, dynamic>> getProduct(String productId) async {
    final data = await _get('/v1/products/$productId');
    return Map<String, dynamic>.from(data as Map);
  }

  /// Update product metadata and base pricing (synced across Product, ProductVariant, and ProductPrice).
  Future<Map<String, dynamic>> updateProduct(
    String productId,
    Map<String, dynamic> payload,
  ) async {
    final sanitized = _sanitizeDtoPayload(payload, _updateProductAllowedKeys);
    final data = await _patch('/v1/products/$productId', sanitized);
    return Map<String, dynamic>.from(data as Map);
  }

  /// Update variant-level fields and pricing.
  Future<Map<String, dynamic>> updateProductVariant(
    String productId,
    String variantId,
    Map<String, dynamic> payload,
  ) async {
    final sanitized = _sanitizeDtoPayload(payload, _updateVariantAllowedKeys);
    final data = await _patch('/v1/products/$productId/variants/$variantId', sanitized);
    return Map<String, dynamic>.from(data as Map);
  }

  dynamic _decodeJson(http.Response res) {
    dynamic body;
    try {
      body = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    } catch (_) {
      body = {'message': res.body};
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return body;
    final msg = (body is Map && body['message'] != null)
        ? (body['message'] is List ? (body['message'] as List).join(', ') : body['message'].toString())
        : 'Request failed (${res.statusCode})';
    throw TalaApiException(res.statusCode, msg);
  }

  Future<Map<String, dynamic>> getDashboard({
    required String from,
    required String to,
    String trendGranularity = 'daily',
  }) async {
    final data = await _get('/v1/dashboard/control-center', query: {
      'from': from,
      'to': to,
      'compareMode': 'previous_period',
      'trendGranularity': trendGranularity,
    });
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<Map<String, dynamic>>> getInvoices({String search = ''}) async {
    final query = <String, String>{'limit': '50'};
    if (search.trim().isNotEmpty) query['search'] = search.trim();
    final data = await _get('/v1/invoices', query: query);
    final items = (data['items'] as List? ?? []);
    return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  Future<Map<String, dynamic>> getInventory({String search = ''}) async {
    final query = <String, String>{'limit': '100'};
    if (search.trim().isNotEmpty) query['search'] = search.trim();
    final data = await _get('/v1/inventory', query: query);
    return Map<String, dynamic>.from(data as Map);
  }

  Future<List<TalaRealtimeEvent>> getRecentEvents() async {
    final data = await _get('/v1/events/recent', query: {'limit': '30'});
    final items = (data['items'] as List? ?? []);
    return items
        .map((e) => TalaRealtimeEvent.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  /// Fetch all store users for Owner team management.
  Future<List<Map<String, dynamic>>> getUsers({String search = ''}) async {
    final query = <String, String>{'limit': '100'};
    if (search.trim().isNotEmpty) query['search'] = search.trim();
    final data = await _get('/v1/users', query: query);
    final items = (data['items'] as List? ?? []);
    return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  /// Fetch all available roles.
  Future<List<Map<String, dynamic>>> getRoles() async {
    final data = await _get('/v1/roles');
    final items = (data['items'] as List? ?? []);
    return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  /// Create a new staff user.
  Future<Map<String, dynamic>> createUser({
    required String fullName,
    required String fullNameAr,
    required String email,
    required String password,
    String? phone,
    required List<String> roleCodes,
  }) async {
    final payload = <String, dynamic>{
      'fullName': fullName.trim(),
      'fullNameAr': fullNameAr.trim().isEmpty ? fullName.trim() : fullNameAr.trim(),
      'email': email.trim(),
      'password': password,
      'roleCodes': roleCodes,
    };
    if (phone != null && phone.trim().isNotEmpty) {
      payload['phone'] = phone.trim();
    }
    final data = await _post('/v1/users', payload);
    return Map<String, dynamic>.from(data as Map);
  }

  /// Update user profile fields.
  Future<Map<String, dynamic>> updateUser(
    String userId, {
    String? fullName,
    String? fullNameAr,
    String? phone,
  }) async {
    final payload = <String, dynamic>{};
    if (fullName != null) payload['fullName'] = fullName.trim();
    if (fullNameAr != null) payload['fullNameAr'] = fullNameAr.trim();
    if (phone != null) payload['phone'] = phone.trim();
    final data = await _patch('/v1/users/$userId', payload);
    return Map<String, dynamic>.from(data as Map);
  }

  /// Update assigned roles for a user.
  Future<Map<String, dynamic>> updateUserRoles(String userId, List<String> roleCodes) async {
    final data = await _patch('/v1/users/$userId/roles', {'roleCodes': roleCodes});
    return Map<String, dynamic>.from(data as Map);
  }

  /// Activate or block a user account.
  Future<Map<String, dynamic>> toggleUserActive(String userId, bool active) async {
    final data = await _patch('/v1/users/$userId/status', {'isActive': active});
    return Map<String, dynamic>.from(data as Map);
  }

  /// Delete a user without historical sales or shift records.
  Future<void> deleteUser(String userId) async {
    await _delete('/v1/users/$userId');
  }

  /// Fetch all operations performed by a user during their shift.
  Future<Map<String, dynamic>> getUserShiftActivity(
    String userId, {
    String? shiftId,
  }) async {
    final query = shiftId != null ? {'shiftId': shiftId} : null;
    final data = await _get('/v1/users/$userId/shift-activity', query: query);
    return Map<String, dynamic>.from(data as Map);
  }

  /// Fetch active store colleagues and unread DM counts.
  Future<Map<String, dynamic>> getChatContacts() async {
    final data = await _get('/v1/chat/contacts');
    return Map<String, dynamic>.from(data as Map);
  }

  /// Fetch Team group chat or private 1-to-1 messages.
  Future<List<Map<String, dynamic>>> getChatMessages({String? peerId}) async {
    final query = peerId != null ? {'peerId': peerId, 'limit': '80'} : {'limit': '80'};
    final data = await _get('/v1/chat/messages', query: query);
    final items = (data['items'] as List? ?? []);
    return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
  }

  /// Send a Team or Private chat message.
  Future<Map<String, dynamic>> sendChatMessage({
    required String body,
    String? recipientId,
  }) async {
    final payload = <String, dynamic>{'body': body.trim()};
    if (recipientId != null) payload['recipientId'] = recipientId;
    final data = await _post('/v1/chat/messages', payload);
    return Map<String, dynamic>.from(data as Map);
  }

  /// Mark unread private messages from peerId as read.
  Future<void> markChatRead(String peerId) async {
    await _post('/v1/chat/messages/read', {'peerId': peerId});
  }

  void disconnectRealtimeStream() {
    _sseCancelled = true;
    _activeSseClient?.close();
    _activeSseClient = null;
  }

  /// Connects to GET /api/v1/events/stream (SSE) and yields live store events.
  Stream<TalaRealtimeEvent> subscribeRealtimeEvents({
    required void Function(bool connected) onConnectionChanged,
  }) async* {
    _sseCancelled = false;
    while (!_sseCancelled && accessToken != null && accessToken!.isNotEmpty) {
      http.Client? sseClient;
      try {
        sseClient = _buildClient();
        _activeSseClient = sseClient;
        final req = http.Request('GET', _uri('/v1/events/stream'));
        req.headers['Authorization'] = 'Bearer $accessToken';
        req.headers['Accept'] = 'text/event-stream';
        req.headers['Cache-Control'] = 'no-cache';

        final streamed = await sseClient.send(req);
        if (streamed.statusCode == 401) {
          onConnectionChanged(false);
          final refreshed = await tryRefresh();
          if (!refreshed) break;
          continue;
        }
        if (streamed.statusCode != 200) {
          onConnectionChanged(false);
          await Future.delayed(const Duration(seconds: 5));
          continue;
        }

        onConnectionChanged(true);
        String? currentEventType;
        final dataBuffer = StringBuffer();

        await for (final line in streamed.stream
            .transform(utf8.decoder)
            .transform(const LineSplitter())) {
          if (line.startsWith('event:')) {
            currentEventType = line.substring(6).trim();
          } else if (line.startsWith('data:')) {
            dataBuffer.writeln(line.substring(5).trim());
          } else if (line.isEmpty) {
            final raw = dataBuffer.toString().trim();
            dataBuffer.clear();
            if (raw.isNotEmpty && currentEventType != 'HEARTBEAT') {
              try {
                final decoded = jsonDecode(raw);
                if (decoded is Map<String, dynamic> && decoded['type'] != null) {
                  yield TalaRealtimeEvent.fromJson(decoded);
                }
              } catch (_) {}
            }
            currentEventType = null;
          }
        }
      } catch (_) {
        onConnectionChanged(false);
      } finally {
        sseClient?.close();
      }
      await Future.delayed(const Duration(seconds: 4));
    }
    onConnectionChanged(false);
  }
}
