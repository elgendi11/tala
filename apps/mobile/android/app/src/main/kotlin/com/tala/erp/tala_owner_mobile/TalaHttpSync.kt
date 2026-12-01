package com.tala.erp.tala_owner_mobile

import android.content.Context
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.URL
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

object TalaHttpSync {
    sealed class SyncOutcome {
        object Ok : SyncOutcome()
        object Unauthorized : SyncOutcome()
        object SessionRevoked : SyncOutcome()
        data class NetworkError(val message: String) : SyncOutcome()
    }

    private val permissiveTrustManagers: Array<TrustManager> = arrayOf(
        object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        }
    )

    private val pilotSslContext: SSLContext = SSLContext.getInstance("TLS").apply {
        init(null, permissiveTrustManagers, SecureRandom())
    }

    private val pilotHostnameVerifier = HostnameVerifier { _, _ -> true }

    fun apiUrl(baseUrl: String, path: String): String {
        val clean = baseUrl.trim().replace(Regex("/+$"), "")
        val prefix = if (clean.endsWith("/api")) clean else "$clean/api"
        return "$prefix$path"
    }

    fun openConnection(fullUrl: String, connectTimeoutMs: Int = 5000, readTimeoutMs: Int = 8000): HttpURLConnection {
        val conn = URL(fullUrl).openConnection() as HttpURLConnection
        if (conn is HttpsURLConnection) {
            conn.sslSocketFactory = pilotSslContext.socketFactory
            conn.hostnameVerifier = pilotHostnameVerifier
        }
        conn.connectTimeout = connectTimeoutMs
        conn.readTimeout = readTimeoutMs
        conn.useCaches = false
        return conn
    }

    fun probeHealth(baseUrl: String): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = openConnection(apiUrl(baseUrl, "/v1/health"), connectTimeoutMs = 2200, readTimeoutMs = 2400)
            conn.requestMethod = "GET"
            conn.setRequestProperty("Accept", "application/json")
            if (conn.responseCode != 200) return false
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            json.optString("status") == "ok" && json.optString("service") == "tala-api"
        } catch (_: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    fun discoverActiveServer(context: Context): String? {
        for (candidate in TalaPrefsBridge.getCandidateUrls(context)) {
            if (probeHealth(candidate)) {
                TalaPrefsBridge.setServerUrl(context, candidate)
                return candidate
            }
        }

        // Fallback: fast /24 LAN scan on port 8443 so background sync survives DHCP IP changes
        val prefixes = mutableSetOf<String>()
        val selfIps = mutableSetOf<String>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces()
            while (ifaces.hasMoreElements()) {
                val addrs = ifaces.nextElement().inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr.isLoopbackAddress) continue
                    val ip = addr.hostAddress ?: continue
                    if (!isPrivateLanIpv4(ip)) continue
                    selfIps.add(ip)
                    val p = ip.split(".")
                    if (p.size == 4) prefixes.add("${p[0]}.${p[1]}.${p[2]}")
                }
            }
        } catch (_: Exception) {
            return null
        }

        if (prefixes.isEmpty()) return null

        val pool = Executors.newFixedThreadPool(48)
        try {
            for (prefix in prefixes.take(2)) {
                val futures = (1..254)
                    .map { "$prefix.$it" }
                    .filter { !selfIps.contains(it) }
                    .map { ip ->
                        pool.submit<String?> {
                            try {
                                Socket().use { s ->
                                    s.connect(java.net.InetSocketAddress(InetAddress.getByName(ip), 8443), 380)
                                }
                                "https://$ip:8443"
                            } catch (_: Exception) {
                                null
                            }
                        }
                    }

                for (f in futures) {
                    val candidate = try {
                        f.get(900, TimeUnit.MILLISECONDS)
                    } catch (_: Exception) {
                        null
                    }
                    if (candidate != null && probeHealth(candidate)) {
                        TalaPrefsBridge.setServerUrl(context, candidate)
                        return candidate
                    }
                }
            }
        } finally {
            pool.shutdownNow()
        }
        return null
    }

    private fun isPrivateLanIpv4(ip: String): Boolean {
        val parts = ip.split(".")
        if (parts.size != 4) return false
        val a = parts[0].toIntOrNull() ?: return false
        val b = parts[1].toIntOrNull() ?: return false
        return a == 10 || (a == 192 && b == 168) || (a == 172 && b in 16..31)
    }

    fun refreshSession(context: Context, failedAccessToken: String): SyncOutcome {
        synchronized(TalaPrefsBridge.tokenLock) {
            val latestAccess = TalaPrefsBridge.getAccessToken(context) ?: return SyncOutcome.SessionRevoked
            if (latestAccess != failedAccessToken) {
                // Already refreshed on another thread
                return SyncOutcome.Ok
            }

            val refreshToken = TalaPrefsBridge.getRefreshToken(context) ?: return SyncOutcome.SessionRevoked
            val baseUrl = TalaPrefsBridge.getServerUrl(context)
            var conn: HttpURLConnection? = null
            try {
                conn = openConnection(apiUrl(baseUrl, "/v1/auth/refresh"), connectTimeoutMs = 5000, readTimeoutMs = 8000)
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.setRequestProperty("Accept", "application/json")
                OutputStreamWriter(conn.outputStream).use { w ->
                    w.write(JSONObject().put("refreshToken", refreshToken).toString())
                }
                val code = conn.responseCode
                if (code == 401 || code == 403) {
                    TalaPrefsBridge.clearSessionTokens(context)
                    return SyncOutcome.SessionRevoked
                }
                if (code !in 200..299) {
                    return SyncOutcome.NetworkError("HTTP $code")
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val nextAccess = json.optString("accessToken", "")
                val nextRefresh = json.optString("refreshToken", "")
                if (nextAccess.isEmpty()) {
                    TalaPrefsBridge.clearSessionTokens(context)
                    return SyncOutcome.SessionRevoked
                }
                TalaPrefsBridge.saveTokens(context, nextAccess, nextRefresh)
                return SyncOutcome.Ok
            } catch (e: Exception) {
                return SyncOutcome.NetworkError(e.message ?: "Refresh network error")
            } finally {
                conn?.disconnect()
            }
        }
    }

    fun syncMissedRecentEvents(context: Context, isRetry: Boolean = false): SyncOutcome {
        val token = TalaPrefsBridge.getAccessToken(context) ?: return SyncOutcome.SessionRevoked
        val baseUrl = TalaPrefsBridge.getServerUrl(context)
        val isArabic = TalaPrefsBridge.isArabic(context)

        var conn: HttpURLConnection? = null
        try {
            conn = openConnection(apiUrl(baseUrl, "/v1/events/recent?limit=15"))
            conn.requestMethod = "GET"
            conn.setRequestProperty("Authorization", "Bearer $token")
            conn.setRequestProperty("Accept", "application/json")

            val code = conn.responseCode
            if (code == 401) {
                if (isRetry) return SyncOutcome.Unauthorized
                val refreshed = refreshSession(context, token)
                return if (refreshed is SyncOutcome.Ok) {
                    syncMissedRecentEvents(context, isRetry = true)
                } else {
                    refreshed
                }
            }
            if (code !in 200..299) {
                return SyncOutcome.NetworkError("HTTP $code")
            }

            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val items = json.optJSONArray("items") ?: return SyncOutcome.Ok

            // Process oldest -> newest so notifications appear in chronological order
            for (i in items.length() - 1 downTo 0) {
                val ev = items.optJSONObject(i) ?: continue
                notifyIfUnseen(context, ev, isArabic)
            }
            return SyncOutcome.Ok
        } catch (e: Exception) {
            return SyncOutcome.NetworkError(e.message ?: "Recent fetch error")
        } finally {
            conn?.disconnect()
        }
    }

    fun notifyIfUnseen(context: Context, ev: JSONObject, isArabic: Boolean) {
        val id = ev.optString("id", "")
        val type = ev.optString("type", "")
        if (id.isEmpty() || type == "HEARTBEAT") return

        if (!TalaPrefsBridge.markEventSeenIfNew(context, id)) return

        if (type == "CHAT_MESSAGE") {
            val senderId = ev.optJSONObject("meta")?.optString("senderId", "").orEmpty()
            val currentUserId = TalaPrefsBridge.getCurrentUserId(context).orEmpty()
            if (senderId.isNotEmpty() && senderId == currentUserId) return
        }

        val title = if (isArabic) {
            ev.optString("titleAr", ev.optString("title", "إشعار تلا"))
        } else {
            ev.optString("title", "TALA Alert")
        }
        val body = if (isArabic) {
            ev.optString("messageAr", ev.optString("message", ""))
        } else {
            ev.optString("message", "")
        }
        if (title.isNotEmpty() || body.isNotEmpty()) {
            TalaNotifier.showEventNotification(context, id, title, body)
        }
    }

    fun streamEventsOnce(
        context: Context,
        shouldContinue: () -> Boolean,
        onConnected: (Boolean) -> Unit
    ): SyncOutcome {
        val token = TalaPrefsBridge.getAccessToken(context) ?: return SyncOutcome.SessionRevoked
        val baseUrl = TalaPrefsBridge.getServerUrl(context)
        val isArabic = TalaPrefsBridge.isArabic(context)

        var conn: HttpURLConnection? = null
        try {
            // Read timeout 45s (> server 25s HEARTBEAT interval) detects silently dropped Wi-Fi sockets cleanly
            conn = openConnection(
                apiUrl(baseUrl, "/v1/events/stream"),
                connectTimeoutMs = 5000,
                readTimeoutMs = 45000
            )
            conn.requestMethod = "GET"
            conn.setRequestProperty("Authorization", "Bearer $token")
            conn.setRequestProperty("Accept", "text/event-stream")
            conn.setRequestProperty("Cache-Control", "no-cache")

            val code = conn.responseCode
            if (code == 401) {
                onConnected(false)
                val refreshed = refreshSession(context, token)
                return if (refreshed is SyncOutcome.Ok) SyncOutcome.Unauthorized else refreshed
            }
            if (code !in 200..299) {
                onConnected(false)
                return SyncOutcome.NetworkError("HTTP $code")
            }

            onConnected(true)
            val reader = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8))
            var currentEvent: String? = null
            val dataBuffer = StringBuilder()

            while (shouldContinue()) {
                val line = reader.readLine() ?: break
                when {
                    line.startsWith("event:") -> {
                        currentEvent = line.substring(6).trim()
                    }
                    line.startsWith("data:") -> {
                        dataBuffer.append(line.substring(5).trim())
                    }
                    line.isEmpty() -> {
                        val raw = dataBuffer.toString().trim()
                        dataBuffer.setLength(0)
                        if (raw.isNotEmpty() && currentEvent != "HEARTBEAT") {
                            try {
                                val decoded = JSONObject(raw)
                                if (decoded.has("type")) {
                                    notifyIfUnseen(context, decoded, isArabic)
                                }
                            } catch (_: Exception) {
                            }
                        }
                        currentEvent = null
                    }
                }
            }
            onConnected(false)
            return SyncOutcome.Ok
        } catch (e: Exception) {
            onConnected(false)
            return SyncOutcome.NetworkError(e.message ?: "SSE error")
        } finally {
            conn?.disconnect()
        }
    }
}
