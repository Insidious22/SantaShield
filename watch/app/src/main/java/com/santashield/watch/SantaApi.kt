package com.santashield.watch

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

data class AuditState(
    val matching: Int,
    val expected: Int,
    val issuesCount: Int,
    val merkleMatch: Boolean,
    val issueIds: List<String>,
)

class ApiException(message: String, val status: Int = 0) : Exception(message)

class SantaApi(context: Context) {
    private val prefs = context.getSharedPreferences("santashield_watch", Context.MODE_PRIVATE)

    companion object {
        const val DEFAULT_REGION = "us-east-1"
        const val DEFAULT_CLIENT_ID = "nvstim48siufbkpv26hr0nhvv"
        const val DEFAULT_AWS_API = "https://44-219-201-24.sslip.io/api"
        const val DEFAULT_LOCAL_URL = "http://192.168.100.156:8765"
    }

    var isLocal: Boolean
        get() = prefs.getBoolean("is_local", false)
        set(value) = prefs.edit().putBoolean("is_local", value).apply()

    var localBaseUrl: String
        get() = prefs.getString("local_url", DEFAULT_LOCAL_URL) ?: DEFAULT_LOCAL_URL
        set(value) = prefs.edit().putString("local_url", value.trimEnd('/')).apply()

    val username: String?
        get() = prefs.getString("username", null)

    val hasSession: Boolean
        get() = isLocal || (!prefs.getString("access_token", null).isNullOrBlank())

    fun clearSession() {
        prefs.edit()
            .remove("access_token")
            .remove("refresh_token")
            .remove("expires_at")
            .remove("username")
            .apply()
    }

    fun login(user: String, password: String): String {
        val body = JSONObject()
            .put("AuthFlow", "USER_PASSWORD_AUTH")
            .put("ClientId", DEFAULT_CLIENT_ID)
            .put(
                "AuthParameters",
                JSONObject()
                    .put("USERNAME", user.trim())
                    .put("PASSWORD", password),
            )

        val res = cognitoCall("InitiateAuth", body)
        val auth = res.optJSONObject("AuthenticationResult")
            ?: throw ApiException("La cuenta requiere un paso adicional en Cognito.")
        val access = auth.optString("AccessToken")
        val refresh = auth.optString("RefreshToken")
        val expiresIn = auth.optLong("ExpiresIn", 3600L)
        if (access.isBlank()) throw ApiException("Token vacío desde Cognito.")

        prefs.edit()
            .putString("access_token", access)
            .putString("refresh_token", refresh)
            .putLong("expires_at", System.currentTimeMillis() + (expiresIn - 30) * 1000L)
            .putString("username", user.trim())
            .apply()
        return user.trim()
    }

    private fun refreshIfNeeded(): String {
        val token = prefs.getString("access_token", null)
        val expiresAt = prefs.getLong("expires_at", 0L)
        if (!token.isNullOrBlank() && System.currentTimeMillis() < expiresAt) {
            return token
        }
        val refresh = prefs.getString("refresh_token", null)
        if (refresh.isNullOrBlank()) {
            throw ApiException("Inicia sesión en AWS primero.", 401)
        }
        val body = JSONObject()
            .put("AuthFlow", "REFRESH_TOKEN_AUTH")
            .put("ClientId", DEFAULT_CLIENT_ID)
            .put("AuthParameters", JSONObject().put("REFRESH_TOKEN", refresh))
        val res = cognitoCall("InitiateAuth", body)
        val auth = res.optJSONObject("AuthenticationResult")
            ?: throw ApiException("Sesión expirada. Vuelve a iniciar sesión.", 401)
        val newAccess = auth.optString("AccessToken")
        val expiresIn = auth.optLong("ExpiresIn", 3600L)
        if (newAccess.isBlank()) throw ApiException("Sesión expirada.", 401)
        prefs.edit()
            .putString("access_token", newAccess)
            .putLong("expires_at", System.currentTimeMillis() + (expiresIn - 30) * 1000L)
            .apply()
        return newAccess
    }

    fun audit(): AuditState {
        val json = apiCall("GET", "/audit", null)
        val issues = json.optJSONArray("issues") ?: JSONArray()
        val ids = mutableListOf<String>()
        for (i in 0 until issues.length()) {
            val item = issues.optJSONObject(i) ?: continue
            if (item.optString("type") != "unexpected") {
                val id = item.optString("id")
                if (id.isNotBlank()) ids.add(id)
            }
        }
        val merkle = json.optJSONObject("merkle")
        return AuditState(
            matching = json.optInt("matching", 0),
            expected = json.optInt("expected", 0),
            issuesCount = issues.length(),
            merkleMatch = merkle?.optBoolean("match", issues.length() == 0) ?: (issues.length() == 0),
            issueIds = ids,
        )
    }

    fun sabotage() {
        apiCall("POST", "/demo", JSONObject())
    }

    fun recover(ids: List<String>): Int {
        if (ids.isEmpty()) return 0
        val arr = JSONArray()
        ids.take(20).forEach { arr.put(it) }
        val json = apiCall("POST", "/recover", JSONObject().put("ids", arr))
        return json.optJSONArray("repaired")?.length() ?: 0
    }

    fun resetPractice() {
        apiCall("POST", "/practice-reset", JSONObject())
    }

    private fun cognitoCall(action: String, payload: JSONObject): JSONObject {
        val url = URL("https://cognito-idp.$DEFAULT_REGION.amazonaws.com/")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 9000
            readTimeout = 12000
            doOutput = true
            setRequestProperty("Content-Type", "application/x-amz-json-1.1")
            setRequestProperty("X-Amz-Target", "AWSCognitoIdentityProviderService.$action")
        }
        return executeJson(conn, payload.toString(), isCognito = true)
    }

    private fun apiCall(method: String, path: String, payload: JSONObject?): JSONObject {
        val base = if (isLocal) "$localBaseUrl/api" else DEFAULT_AWS_API
        val url = URL(base + path)
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 9000
            readTimeout = 15000
            setRequestProperty("Accept", "application/json")
            if (!isLocal) {
                setRequestProperty("Authorization", "Bearer ${refreshIfNeeded()}")
            }
            if (payload != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
        }
        return executeJson(conn, payload?.toString(), isCognito = false)
    }

    private fun executeJson(
        conn: HttpURLConnection,
        body: String?,
        isCognito: Boolean,
    ): JSONObject {
        try {
            if (body != null) {
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.use {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).readText()
            }.orEmpty()
            val json = try {
                if (text.isNotBlank()) JSONObject(text) else JSONObject()
            } catch (_: Exception) {
                JSONObject()
            }
            if (code !in 200..299) {
                val msg = if (isCognito) {
                    json.optString("message").ifBlank { "Usuario o contraseña inválidos." }
                } else {
                    json.optString("error").ifBlank { "Error HTTP $code" }
                }
                if (code == 401 && !isLocal) clearSession()
                throw ApiException(msg, code)
            }
            return json
        } finally {
            conn.disconnect()
        }
    }
}
