package com.tala.erp.tala_owner_mobile

import android.content.Context
import org.json.JSONArray

object TalaPrefsBridge {
    private const val FLUTTER_PREFS = "FlutterSharedPreferences"
    private const val BG_PREFS = "tala_bg_state"

    private const val KEY_SERVER_URL = "flutter.tala_server_url"
    private const val KEY_SERVER_URLS_CSV = "flutter.tala_server_urls_csv"
    private const val KEY_ACCESS_TOKEN = "flutter.tala_access_token"
    private const val KEY_REFRESH_TOKEN = "flutter.tala_refresh_token"
    private const val KEY_USER_JSON = "flutter.tala_user_json"
    private const val KEY_LANG = "flutter.tala_lang"
    private const val KEY_BG_ENABLED = "flutter.tala_bg_enabled"

    private const val KEY_SEEN_IDS = "tala_seen_event_ids_json"
    private const val MAX_SEEN_IDS = 150
    private const val PRODUCTION_SERVER_URL = "https://erp-talastore.shop"

    val tokenLock = Any()
    private val seenLock = Any()

    private fun isStaleServerUrl(url: String): Boolean {
        val lower = url.lowercase()
        return lower.contains("10.0.2.2") || lower.contains("trycloudflare.com")
    }

    fun getServerUrl(context: Context): String {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SERVER_URL, null)?.trim().orEmpty()
        if (raw.isNotEmpty() && !isStaleServerUrl(raw)) {
            return normalizeUrl(raw)
        }
        if (raw.isNotEmpty() && isStaleServerUrl(raw)) {
            setServerUrl(context, PRODUCTION_SERVER_URL)
        }
        return PRODUCTION_SERVER_URL
    }

    fun setServerUrl(context: Context, url: String) {
        val norm = normalizeUrl(url)
        if (norm.isEmpty()) return
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        val saved = getCandidateUrls(context).filter { it != norm }.take(7)
        val nextCsv = (listOf(norm) + saved).joinToString("\n")
        prefs.edit()
            .putString(KEY_SERVER_URL, norm)
            .putString(KEY_SERVER_URLS_CSV, nextCsv)
            .apply()
    }

    fun getCandidateUrls(context: Context): List<String> {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        val list = mutableListOf<String>()
        val active = prefs.getString(KEY_SERVER_URL, null)
        if (!active.isNullOrBlank() && !isStaleServerUrl(active)) {
            list.add(normalizeUrl(active))
        }

        list.add(PRODUCTION_SERVER_URL)

        val csv = prefs.getString(KEY_SERVER_URLS_CSV, null).orEmpty()
        csv.split("\n")
            .map { normalizeUrl(it) }
            .filter { it.isNotEmpty() && !isStaleServerUrl(it) }
            .forEach { list.add(it) }

        listOf(
            PRODUCTION_SERVER_URL,
            "https://Mahmouds-MacBook-Pro.local:8443",
            "https://10.10.3.120:8443",
            "https://192.168.1.6:8443"
        ).forEach { list.add(it) }

        return list.filter { it.isNotEmpty() && !isStaleServerUrl(it) }.distinct()
    }

    fun getAccessToken(context: Context): String? {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        return prefs.getString(KEY_ACCESS_TOKEN, null)?.takeIf { it.isNotBlank() }
    }

    fun getRefreshToken(context: Context): String? {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        return prefs.getString(KEY_REFRESH_TOKEN, null)?.takeIf { it.isNotBlank() }
    }

    fun getCurrentUserId(context: Context): String? {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_USER_JSON, null) ?: return null
        return try {
            org.json.JSONObject(raw).optString("id", "").takeIf { it.isNotBlank() }
        } catch (_: Exception) {
            null
        }
    }

    fun saveTokens(context: Context, accessToken: String, refreshToken: String?) {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        val editor = prefs.edit().putString(KEY_ACCESS_TOKEN, accessToken)
        if (!refreshToken.isNullOrBlank()) {
            editor.putString(KEY_REFRESH_TOKEN, refreshToken)
        }
        editor.apply()
    }

    fun clearSessionTokens(context: Context) {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .apply()
    }

    fun isArabic(context: Context): Boolean {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        return (prefs.getString(KEY_LANG, "ar") ?: "ar") == "ar"
    }

    fun isBackgroundEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_BG_ENABLED, true)
    }

    fun setBackgroundEnabled(context: Context, enabled: Boolean) {
        val prefs = context.getSharedPreferences(FLUTTER_PREFS, Context.MODE_PRIVATE)
        prefs.edit().putBoolean(KEY_BG_ENABLED, enabled).apply()
    }

    fun hasActiveSession(context: Context): Boolean {
        return getAccessToken(context) != null
    }

    fun markEventSeenIfNew(context: Context, eventId: String): Boolean {
        val clean = eventId.trim()
        if (clean.isEmpty()) return false

        synchronized(seenLock) {
            val prefs = context.getSharedPreferences(BG_PREFS, Context.MODE_PRIVATE)
            val arr = try {
                JSONArray(prefs.getString(KEY_SEEN_IDS, "[]") ?: "[]")
            } catch (_: Exception) {
                JSONArray()
            }

            val items = mutableListOf<String>()
            for (i in 0 until arr.length()) {
                val id = arr.optString(i, "")
                if (id == clean) return false
                if (id.isNotEmpty()) items.add(id)
            }

            items.add(clean)
            while (items.size > MAX_SEEN_IDS) {
                items.removeAt(0)
            }

            val next = JSONArray()
            items.forEach { next.put(it) }
            prefs.edit().putString(KEY_SEEN_IDS, next.toString()).apply()
            return true
        }
    }

    fun normalizeUrl(raw: String): String {
        var clean = raw.trim().replace(Regex("/+$"), "")
        if (clean.isEmpty()) return ""
        if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = "https://$clean"
        }
        return clean
    }
}
