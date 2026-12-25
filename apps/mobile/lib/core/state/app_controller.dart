import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart' show debugPrint, kIsWeb;
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/background_sync_bridge.dart';
import '../services/notification_service.dart';
import '../services/server_discovery.dart';
import '../services/tala_api_service.dart';

enum DashboardPeriod { today, week, month }

class AppController extends ChangeNotifier with WidgetsBindingObserver {
  static const _kServerUrl = 'tala_server_url';
  static const _kSavedUrls = 'tala_saved_server_urls';
  static const _kSavedUrlsCsv = 'tala_server_urls_csv';
  static const _kBgEnabled = 'tala_bg_enabled';
  static const _kAccessToken = 'tala_access_token';
  static const _kRefreshToken = 'tala_refresh_token';
  static const _kUserJson = 'tala_user_json';
  static const _kLang = 'tala_lang';
  static const _kDarkMode = 'tala_dark_mode';
  static const _kCacheDashboard = 'tala_cache_dashboard';
  static const _kCacheInvoices = 'tala_cache_invoices';
  static const _kCacheInventory = 'tala_cache_inventory';
  static const _kCacheInventoryVal = 'tala_cache_inventory_val';
  static const _kCacheUpdatedAt = 'tala_cache_updated_at';

  // Production server URL — override at build time with --dart-define=TALA_SERVER_URL=...
  static const String productionServerUrl = 'https://erp-talastore.shop';

  static const String _builtInUrl = String.fromEnvironment(
    'TALA_SERVER_URL',
    defaultValue: productionServerUrl,
  );

  // Priority zero-config fallbacks (Production domain first, then LAN hosts).
  static const List<String> _builtinCandidates = [
    productionServerUrl,
    'https://Mahmouds-MacBook-Pro.local:8443',
    'https://10.10.3.120:8443',
    'https://192.168.1.6:8443',
  ];

  static String get _defaultBaseUrl => kIsWeb ? Uri.base.origin : _builtInUrl;

  static bool _isStaleUrl(String url) {
    final lower = url.toLowerCase();
    return lower.contains('10.0.2.2') || lower.contains('trycloudflare.com');
  }

  /// Migrates stale emulator (10.0.2.2) or retired trycloudflare.com URLs to production.
  static String _sanitizeSavedUrl(String? saved) {
    if (saved == null || saved.trim().isEmpty) return _defaultBaseUrl;
    if (_isStaleUrl(saved)) return _defaultBaseUrl;
    final normalized = normalizeServerUrl(saved);
    return normalized.isEmpty ? _defaultBaseUrl : normalized;
  }

  final TalaApiService api = TalaApiService(baseUrl: _defaultBaseUrl);
  final TalaNotificationService notifications = TalaNotificationService();

  bool initialized = false;
  bool isAuthenticated = false;
  bool justLoggedIn = false;
  bool isDark = true;
  bool isArabic = true;
  bool sseConnected = false;
  bool isDiscoveringServer = false;
  bool backgroundAlertsEnabled = true;
  bool _observerRegistered = false;

  String serverUrl = _defaultBaseUrl;
  List<String> savedServerUrls = [];
  DateTime? lastSyncedAt;
  Map<String, dynamic>? currentUser;

  bool get isOwner {
    final roles = (currentUser?['roles'] as List? ?? []).map((e) => e.toString()).toList();
    return roles.contains('OWNER') || roles.contains('SUPER_ADMIN');
  }

  bool get canEditProducts {
    if (isOwner) return true;
    final roles = (currentUser?['roles'] as List? ?? []).map((e) => e.toString()).toList();
    if (roles.contains('STORE_MANAGER') || roles.contains('INVENTORY_MANAGER')) {
      return true;
    }
    final perms = (currentUser?['permissions'] as List? ?? []).map((e) => e.toString()).toList();
    return perms.contains('products:edit') || perms.contains('products.edit');
  }

  DashboardPeriod period = DashboardPeriod.today;
  bool loadingDashboard = false;
  bool loadingInvoices = false;
  bool loadingInventory = false;
  bool loadingTeam = false;
  String? errorMessage;
  String? inventoryError;
  String _lastInventorySearch = '';

  Map<String, dynamic>? dashboard;
  List<Map<String, dynamic>> invoices = [];
  List<Map<String, dynamic>> inventoryItems = [];
  List<Map<String, dynamic>> teamUsers = [];
  List<Map<String, dynamic>> availableRoles = [];
  List<Map<String, dynamic>> chatContacts = [];
  int chatUnreadCount = 0;
  double inventoryTotalValuation = 0;

  List<TalaRealtimeEvent> liveEvents = [];
  int unreadEventsCount = 0;

  final StreamController<TalaRealtimeEvent> _chatEventBus =
      StreamController<TalaRealtimeEvent>.broadcast();
  Stream<TalaRealtimeEvent> get chatEventStream => _chatEventBus.stream;

  StreamSubscription<TalaRealtimeEvent>? _sseSub;
  Timer? _autoRefreshDebounce;
  Future<String?>? _discoveryInFlight;

  Future<void> init() async {
    await notifications.init();
    if (!_observerRegistered) {
      WidgetsBinding.instance.addObserver(this);
      _observerRegistered = true;
    }

    final prefs = await SharedPreferences.getInstance();
    final rawSavedUrl = prefs.getString(_kServerUrl);
    serverUrl = kIsWeb ? Uri.base.origin : _sanitizeSavedUrl(rawSavedUrl);
    final rawSavedList = prefs.getStringList(_kSavedUrls) ?? [];
    savedServerUrls = rawSavedList
        .map(normalizeServerUrl)
        .where((u) => u.isNotEmpty && !_isStaleUrl(u))
        .toSet()
        .toList();
    if (!kIsWeb && !savedServerUrls.contains(_defaultBaseUrl)) {
      savedServerUrls = [_defaultBaseUrl, ...savedServerUrls];
    }
    if (!kIsWeb && !savedServerUrls.contains(serverUrl)) {
      savedServerUrls = [serverUrl, ...savedServerUrls];
    }
    if (!kIsWeb) {
      if (rawSavedUrl != null && _isStaleUrl(rawSavedUrl)) {
        await prefs.setString(_kServerUrl, serverUrl);
      }
      if (rawSavedList.any(_isStaleUrl)) {
        await prefs.setStringList(_kSavedUrls, savedServerUrls);
      }
    }
    backgroundAlertsEnabled = prefs.getBool(_kBgEnabled) ?? true;
    await prefs.setString(_kSavedUrlsCsv, savedServerUrls.join('\n'));

    isArabic = (prefs.getString(_kLang) ?? 'ar') == 'ar';
    isDark = prefs.getBool(_kDarkMode) ?? true;
    api.configure(url: serverUrl, allowSelfSigned: true);
    api.onTokensUpdated = (nextAccess, nextRefresh) {
      SharedPreferences.getInstance().then((p) {
        p.setString(_kAccessToken, nextAccess);
        if (nextRefresh.isNotEmpty) p.setString(_kRefreshToken, nextRefresh);
      });
    };
    api.onSessionExpired = () {
      if (isAuthenticated) logout();
    };

    _hydrateCachedSnapshots(prefs);

    final savedAccess = prefs.getString(_kAccessToken);
    final savedRefresh = prefs.getString(_kRefreshToken);
    final savedUser = prefs.getString(_kUserJson);

    if (savedAccess != null && savedAccess.isNotEmpty) {
      api.accessToken = savedAccess;
      api.refreshToken = savedRefresh;
      if (savedUser != null) {
        try {
          currentUser = Map<String, dynamic>.from(jsonDecode(savedUser) as Map);
        } catch (_) {}
      }
      isAuthenticated = true;
      initialized = true;
      notifyListeners();
      if (backgroundAlertsEnabled) {
        unawaited(BackgroundSyncBridge.start());
      }
      await bootstrapAuthenticatedSession();
      return;
    }

    initialized = true;
    notifyListeners();
    if (!kIsWeb) {
      unawaited(_ensureReachableOnStartup());
    }
  }

  Future<void> _ensureReachableOnStartup() async {
    final ok = await api.checkHealth(serverUrl);
    if (!ok) {
      await autoDiscoverAndSwitch(silent: true);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && isAuthenticated && !kIsWeb) {
      _syncStateFromNativeAndRefresh();
    }
  }

  Future<void> _syncStateFromNativeAndRefresh() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.reload();
      final nativeAccess = prefs.getString(_kAccessToken);
      final nativeRefresh = prefs.getString(_kRefreshToken);
      final nativeUrl = _sanitizeSavedUrl(prefs.getString(_kServerUrl));

      if (nativeAccess != null && nativeAccess.isNotEmpty) {
        api.accessToken = nativeAccess;
        if (nativeRefresh != null && nativeRefresh.isNotEmpty) {
          api.refreshToken = nativeRefresh;
        }
      }
      if (nativeUrl.isNotEmpty && nativeUrl != serverUrl) {
        serverUrl = nativeUrl;
        api.configure(url: nativeUrl, allowSelfSigned: true);
        _startRealtimeStream();
      }
    } catch (_) {}
    await refreshAllSilent();
  }

  Future<void> setBackgroundAlertsEnabled(bool enabled) async {
    backgroundAlertsEnabled = enabled;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kBgEnabled, enabled);
    if (enabled && isAuthenticated) {
      await BackgroundSyncBridge.start();
    } else {
      await BackgroundSyncBridge.stop();
    }
    notifyListeners();
  }

  void _hydrateCachedSnapshots(SharedPreferences prefs) {
    try {
      final rawDash = prefs.getString(_kCacheDashboard);
      if (rawDash != null && rawDash.isNotEmpty) {
        dashboard = Map<String, dynamic>.from(jsonDecode(rawDash) as Map);
      }
      final rawInv = prefs.getString(_kCacheInvoices);
      if (rawInv != null && rawInv.isNotEmpty) {
        final decoded = jsonDecode(rawInv) as List;
        invoices = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
      final rawStock = prefs.getString(_kCacheInventory);
      if (rawStock != null && rawStock.isNotEmpty) {
        final decoded = jsonDecode(rawStock) as List;
        inventoryItems = decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
      inventoryTotalValuation = prefs.getDouble(_kCacheInventoryVal) ?? 0;
      final rawTs = prefs.getString(_kCacheUpdatedAt);
      if (rawTs != null && rawTs.isNotEmpty) {
        lastSyncedAt = DateTime.tryParse(rawTs);
      }
    } catch (_) {}
  }

  Future<void> setLanguage(bool arabic) async {
    isArabic = arabic;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kLang, arabic ? 'ar' : 'en');
    notifyListeners();
  }

  Future<void> toggleTheme() async {
    isDark = !isDark;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kDarkMode, isDark);
    notifyListeners();
  }

  bool _isNetworkFailure(Object e) {
    if (e is TimeoutException) return true;
    final s = e.toString().toLowerCase();
    return s.contains('socketexception') ||
        s.contains('clientexception') ||
        s.contains('timed out') ||
        s.contains('timeoutexception') ||
        s.contains('handshakeexception') ||
        s.contains('connection refused') ||
        s.contains('connection reset') ||
        s.contains('network is unreachable') ||
        s.contains('failed host lookup') ||
        s.contains('software caused connection abort');
  }

  String _formatConnectionError(Object e) {
    if (!_isNetworkFailure(e)) {
      return e.toString();
    }
    final parsed = Uri.tryParse(serverUrl);
    final hostLabel = parsed != null && parsed.host.isNotEmpty
        ? (parsed.hasPort ? '${parsed.host}:${parsed.port}' : parsed.host)
        : serverUrl;

    if (isArabic) {
      return 'تعذر الاتصال بالسيرفر ($hostLabel). تأكد من تشغيل نظام TALA على جهاز الكاشير واتصال الهاتف بنفس شبكة Wi-Fi، أو اضغط "بحث تلقائي".';
    }
    return 'Cannot reach server ($hostLabel). Ensure TALA is running on your host Mac on the same Wi-Fi, or tap Auto-Discover.';
  }

  Future<void> updateServerUrl(String url) async {
    final clean = normalizeServerUrl(url);
    if (clean.isEmpty) return;

    final changed = clean != serverUrl;
    serverUrl = clean;
    savedServerUrls = [
      clean,
      ...savedServerUrls.where((u) => u != clean),
    ].take(8).toList();

    api.configure(url: clean, allowSelfSigned: true);
    errorMessage = null;

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kServerUrl, clean);
    await prefs.setStringList(_kSavedUrls, savedServerUrls);
    await prefs.setString(_kSavedUrlsCsv, savedServerUrls.join('\n'));

    if (isAuthenticated && changed) {
      _startRealtimeStream();
    }
    notifyListeners();
  }

  /// Automatically finds the active TALA server on LAN/Bonjour/saved URLs and switches seamlessly.
  Future<String?> autoDiscoverAndSwitch({bool silent = false}) {
    if (kIsWeb) return Future.value(serverUrl);
    if (_discoveryInFlight != null) return _discoveryInFlight!;

    _discoveryInFlight = _runAutoDiscovery(silent: silent).whenComplete(() {
      _discoveryInFlight = null;
    });
    return _discoveryInFlight!;
  }

  Future<String?> _runAutoDiscovery({required bool silent}) async {
    isDiscoveringServer = true;
    notifyListeners();
    try {
      // Never switch away from the active URL (especially production) when it is healthy.
      if (await api.checkHealth(serverUrl)) {
        return serverUrl;
      }
      // Prefer production server URL before probing LAN or fallback hosts.
      if (serverUrl != _defaultBaseUrl && await api.checkHealth(_defaultBaseUrl)) {
        await updateServerUrl(_defaultBaseUrl);
        return _defaultBaseUrl;
      }
      final found = await discoverReachableServer(
        currentUrl: serverUrl,
        savedUrls: savedServerUrls,
        builtinCandidates: [_builtInUrl, ..._builtinCandidates],
      );
      if (found != null) {
        await updateServerUrl(found);
        return found;
      }
      return null;
    } finally {
      isDiscoveringServer = false;
      notifyListeners();
    }
  }

  Future<bool> testAndConnectServer(String url) async {
    final clean = normalizeServerUrl(url);
    if (clean.isEmpty) return false;
    final ok = await api.checkHealth(clean);
    if (!ok) return false;
    await updateServerUrl(clean);
    if (isAuthenticated) {
      await refreshAllSilent();
      _startRealtimeStream();
    }
    return true;
  }

  Future<String?> login({
    required String url,
    required String email,
    required String password,
  }) async {
    try {
      await updateServerUrl(url);
      final res = await api.login(email, password);
      return await _completeLogin(res);
    } catch (e) {
      if (!kIsWeb && _isNetworkFailure(e)) {
        final recovered = await autoDiscoverAndSwitch(silent: true);
        if (recovered != null) {
          try {
            final res = await api.login(email, password);
            return await _completeLogin(res);
          } catch (retryErr) {
            return _formatConnectionError(retryErr);
          }
        }
      }
      return _formatConnectionError(e);
    }
  }

  Future<String?> _completeLogin(Map<String, dynamic> res) async {
    currentUser = Map<String, dynamic>.from(res['user'] as Map);
    isAuthenticated = true;
    justLoggedIn = true;
    errorMessage = null;

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kAccessToken, api.accessToken ?? '');
    await prefs.setString(_kRefreshToken, api.refreshToken ?? '');
    await prefs.setString(_kUserJson, jsonEncode(currentUser));

    notifyListeners();
    if (backgroundAlertsEnabled) {
      unawaited(BackgroundSyncBridge.start());
    }
    await bootstrapAuthenticatedSession();
    return null;
  }

  void acknowledgeLoginIntro() {
    if (justLoggedIn) {
      justLoggedIn = false;
      notifyListeners();
    }
  }

  Future<void> logout() async {
    unawaited(BackgroundSyncBridge.stop());
    _autoRefreshDebounce?.cancel();
    api.accessToken = null;
    api.refreshToken = null;
    api.disconnectRealtimeStream();
    final sub = _sseSub;
    _sseSub = null;
    unawaited(sub?.cancel());

    sseConnected = false;
    justLoggedIn = false;
    currentUser = null;
    isAuthenticated = false;
    errorMessage = null;
    inventoryError = null;
    _lastInventorySearch = '';
    dashboard = null;
    invoices = [];
    inventoryItems = [];
    teamUsers = [];
    availableRoles = [];
    chatContacts = [];
    chatUnreadCount = 0;
    inventoryTotalValuation = 0;
    lastSyncedAt = null;
    liveEvents = [];
    unreadEventsCount = 0;
    notifyListeners();

    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kAccessToken);
    await prefs.remove(_kRefreshToken);
    await prefs.remove(_kUserJson);
    await prefs.remove(_kCacheDashboard);
    await prefs.remove(_kCacheInvoices);
    await prefs.remove(_kCacheInventory);
    await prefs.remove(_kCacheInventoryVal);
    await prefs.remove(_kCacheUpdatedAt);
  }

  Future<void> bootstrapAuthenticatedSession() async {
    await refreshDashboard();
    if (!isAuthenticated) return;
    await Future.wait([
      refreshInvoices(silent: true),
      refreshInventory(silent: true),
      refreshRecentEvents(),
      refreshChatContacts(silent: true),
      if (isOwner) refreshTeam(silent: true),
    ]);
    _startRealtimeStream();
  }

  void _startRealtimeStream() {
    _sseSub?.cancel();
    _sseSub = api.subscribeRealtimeEvents(
      onConnectionChanged: (connected) {
        if (sseConnected != connected) {
          sseConnected = connected;
          notifyListeners();
        }
      },
    ).listen((event) async {
      if (event.type == 'CHAT_MESSAGE') {
        _chatEventBus.add(event);
        final senderId = event.meta?['senderId']?.toString();
        final isMine = senderId != null && senderId == currentUser?['id']?.toString();
        if (!isMine) {
          chatUnreadCount += 1;
          notifyListeners();
          unawaited(refreshChatContacts(silent: true));
          final shouldNotify = await BackgroundSyncBridge.markEventSeenIfNew(event.id);
          if (shouldNotify) {
            notifications.showSaleNotification(
              title: isArabic ? event.titleAr : event.title,
              body: isArabic ? event.messageAr : event.message,
            );
          }
        }
        return;
      }

      liveEvents = [event, ...liveEvents.where((e) => e.id != event.id)].take(50).toList();
      unreadEventsCount += 1;
      notifyListeners();

      // Deduplicate against native Android foreground service so each sale rings once
      final shouldNotify = await BackgroundSyncBridge.markEventSeenIfNew(event.id);
      if (shouldNotify) {
        notifications.showSaleNotification(
          title: isArabic ? event.titleAr : event.title,
          body: isArabic ? event.messageAr : event.message,
        );
      }

      // Auto-refresh immediately on product/offer catalog changes, and debounce full sync
      if (event.type == 'PRODUCT_UPDATED' || event.type == 'OFFER_UPDATED') {
        _autoRefreshDebounce?.cancel();
        _autoRefreshDebounce = Timer(const Duration(milliseconds: 250), () {
          refreshInventory(silent: true);
          refreshDashboard(silent: true);
        });
      } else {
        // Auto-refresh Dashboard, Sales & Inventory immediately (debounced 400ms)
        _autoRefreshDebounce?.cancel();
        _autoRefreshDebounce = Timer(const Duration(milliseconds: 400), () {
          refreshAllSilent();
        });
      }
    });
  }

  void markEventsRead() {
    if (unreadEventsCount != 0) {
      unreadEventsCount = 0;
      notifyListeners();
    }
  }

  Future<void> setPeriod(DashboardPeriod next) async {
    if (period == next) return;
    period = next;
    notifyListeners();
    await refreshDashboard();
  }

  (String, String) _resolvePeriodBounds() {
    final now = DateTime.now();
    final endLocal = DateTime(now.year, now.month, now.day, 23, 59, 59, 999);
    late final DateTime startLocal;
    if (period == DashboardPeriod.today) {
      startLocal = DateTime(now.year, now.month, now.day);
    } else if (period == DashboardPeriod.week) {
      final d = now.subtract(const Duration(days: 6));
      startLocal = DateTime(d.year, d.month, d.day);
    } else {
      startLocal = DateTime(now.year, now.month, 1);
    }
    return (
      startLocal.toUtc().toIso8601String(),
      endLocal.toUtc().toIso8601String(),
    );
  }

  Future<void> refreshAllSilent() async {
    await Future.wait([
      refreshDashboard(silent: true),
      refreshInvoices(silent: true),
      refreshInventory(silent: true),
      if (isOwner) refreshTeam(silent: true),
    ]);
  }

  /// Refresh store users and assignable roles for the Owner Team tab.
  Future<void> refreshTeam({String search = '', bool silent = false}) async {
    if (!isOwner) return;
    if (!silent) {
      loadingTeam = true;
      notifyListeners();
    }
    try {
      final results = await Future.wait([
        api.getUsers(search: search),
        api.getRoles(),
      ]);
      teamUsers = results[0];
      availableRoles = results[1];
    } catch (_) {
      // Keep previous cached team list on transient network error
    } finally {
      loadingTeam = false;
      notifyListeners();
    }
  }

  /// Refresh chat contacts and unread private DM count.
  Future<void> refreshChatContacts({bool silent = false}) async {
    try {
      final res = await api.getChatContacts();
      final items = (res['items'] as List? ?? []);
      chatContacts = items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      chatUnreadCount = (res['totalUnread'] as num?)?.toInt() ?? 0;
      notifyListeners();
    } catch (_) {}
  }

  void clearChatUnreadBadge() {
    if (chatUnreadCount != 0) {
      chatUnreadCount = 0;
      notifyListeners();
    }
  }

  Future<void> refreshDashboard({bool silent = false}) async {
    if (!silent) {
      loadingDashboard = true;
      errorMessage = null;
      notifyListeners();
    }
    try {
      final (from, to) = _resolvePeriodBounds();
      dashboard = await api.getDashboard(from: from, to: to);
      errorMessage = null;
      lastSyncedAt = DateTime.now();
      _persistDashboardCache();
    } catch (e) {
      if (!kIsWeb && _isNetworkFailure(e)) {
        final switched = await autoDiscoverAndSwitch(silent: true);
        if (switched != null) {
          try {
            final (from, to) = _resolvePeriodBounds();
            dashboard = await api.getDashboard(from: from, to: to);
            errorMessage = null;
            lastSyncedAt = DateTime.now();
            _persistDashboardCache();
            return;
          } catch (retryErr) {
            errorMessage = _formatConnectionError(retryErr);
            return;
          }
        }
      }
      if (!silent || dashboard == null) {
        errorMessage = _formatConnectionError(e);
      }
    } finally {
      loadingDashboard = false;
      notifyListeners();
    }
  }

  void _persistDashboardCache() {
    if (dashboard == null) return;
    SharedPreferences.getInstance().then((prefs) {
      prefs.setString(_kCacheDashboard, jsonEncode(dashboard));
      prefs.setString(_kCacheUpdatedAt, (lastSyncedAt ?? DateTime.now()).toIso8601String());
    });
  }

  Future<void> refreshInvoices({String search = '', bool silent = false}) async {
    if (!silent) {
      loadingInvoices = true;
      notifyListeners();
    }
    try {
      invoices = await api.getInvoices(search: search);
      if (search.trim().isEmpty) {
        SharedPreferences.getInstance().then((prefs) {
          prefs.setString(_kCacheInvoices, jsonEncode(invoices));
        });
      }
    } catch (_) {
    } finally {
      loadingInvoices = false;
      notifyListeners();
    }
  }

  Future<void> refreshInventory({String? search, bool silent = false}) async {
    final effectiveSearch = search ?? _lastInventorySearch;
    if (search != null) {
      _lastInventorySearch = search;
    }
    if (!silent) {
      loadingInventory = true;
      inventoryError = null;
      notifyListeners();
    }
    try {
      final res = await api.getInventory(search: effectiveSearch);
      final items = (res['items'] as List? ?? []);
      inventoryItems = items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      final summary = res['summary'] as Map?;
      inventoryTotalValuation = ((summary?['totalValuation'] ?? 0) as num).toDouble();
      inventoryError = null;
      if (effectiveSearch.trim().isEmpty) {
        SharedPreferences.getInstance().then((prefs) {
          prefs.setString(_kCacheInventory, jsonEncode(inventoryItems));
          prefs.setDouble(_kCacheInventoryVal, inventoryTotalValuation);
        });
      }
    } catch (e) {
      debugPrint('refreshInventory failed: $e');
      inventoryError = _formatConnectionError(e);
    } finally {
      loadingInventory = false;
      notifyListeners();
    }
  }

  Future<Map<String, dynamic>> getProductDetails(String productId) async {
    return api.getProduct(productId);
  }

  Future<String?> updateProduct({
    required String productId,
    String? name,
    String? nameAr,
    double? sellingPrice,
    double? purchaseCost,
    double? minSellingPrice,
    int? reorderPoint,
  }) async {
    try {
      double? safeMinPrice = minSellingPrice;
      if (sellingPrice != null && safeMinPrice != null && safeMinPrice > sellingPrice) {
        safeMinPrice = sellingPrice;
      }

      final payload = <String, dynamic>{};
      if (name != null && name.trim().isNotEmpty) payload['name'] = name.trim();
      if (nameAr != null && nameAr.trim().isNotEmpty) payload['nameAr'] = nameAr.trim();
      if (sellingPrice != null) payload['sellingPrice'] = sellingPrice;
      if (purchaseCost != null) payload['purchaseCost'] = purchaseCost;
      if (safeMinPrice != null) payload['minSellingPrice'] = safeMinPrice;
      if (reorderPoint != null) payload['reorderPoint'] = reorderPoint;

      await api.updateProduct(productId, payload);
      await Future.wait([
        refreshInventory(silent: false),
        refreshDashboard(silent: true),
      ]);
      notifyListeners();
      return null;
    } catch (e) {
      debugPrint('updateProduct failed: $e');
      return _formatConnectionError(e);
    }
  }

  Future<String?> updateProductVariant({
    required String productId,
    required String variantId,
    String? variantName,
    String? variantNameAr,
    double? sellingPrice,
    double? purchaseCost,
    double? minSellingPrice,
    int? reorderPoint,
  }) async {
    try {
      double? safeMinPrice = minSellingPrice;
      if (sellingPrice != null && safeMinPrice != null && safeMinPrice > sellingPrice) {
        safeMinPrice = sellingPrice;
      }

      final payload = <String, dynamic>{};
      if (variantName != null && variantName.trim().isNotEmpty) {
        payload['variantName'] = variantName.trim();
      }
      if (variantNameAr != null && variantNameAr.trim().isNotEmpty) {
        payload['variantNameAr'] = variantNameAr.trim();
      }
      if (sellingPrice != null) payload['sellingPrice'] = sellingPrice;
      if (purchaseCost != null) payload['purchaseCost'] = purchaseCost;
      if (safeMinPrice != null) payload['minSellingPrice'] = safeMinPrice;
      if (reorderPoint != null) payload['reorderPoint'] = reorderPoint;

      await api.updateProductVariant(productId, variantId, payload);
      await Future.wait([
        refreshInventory(silent: false),
        refreshDashboard(silent: true),
      ]);
      notifyListeners();
      return null;
    } catch (e) {
      debugPrint('updateProductVariant failed: $e');
      return _formatConnectionError(e);
    }
  }

  Future<String?> applyProductOffer({
    required String variantId,
    double? discountPercent,
    double? offerPrice,
    required int durationHours,
    String? title,
  }) async {
    try {
      await api.createOffer(
        variantId: variantId,
        discountPercent: discountPercent,
        offerPrice: offerPrice,
        durationHours: durationHours,
        title: title,
      );
      await Future.wait([
        refreshInventory(silent: false),
        refreshDashboard(silent: true),
      ]);
      notifyListeners();
      return null;
    } catch (e) {
      debugPrint('applyProductOffer failed: $e');
      return _formatConnectionError(e);
    }
  }

  Future<String?> endProductOffer(String offerId) async {
    try {
      await api.endOffer(offerId);
      await Future.wait([
        refreshInventory(silent: false),
        refreshDashboard(silent: true),
      ]);
      notifyListeners();
      return null;
    } catch (e) {
      debugPrint('endProductOffer failed: $e');
      return _formatConnectionError(e);
    }
  }

  Future<void> refreshRecentEvents() async {
    try {
      liveEvents = await api.getRecentEvents();
      notifyListeners();
    } catch (_) {}
  }

  String formatMoney(num value) {
    final formatted = NumberFormat('#,##0.00', 'en_US').format(value);
    return isArabic ? '$formatted ج.م' : '$formatted EGP';
  }

  @override
  void dispose() {
    if (_observerRegistered) {
      WidgetsBinding.instance.removeObserver(this);
      _observerRegistered = false;
    }
    _sseSub?.cancel();
    _autoRefreshDebounce?.cancel();
    super.dispose();
  }
}
