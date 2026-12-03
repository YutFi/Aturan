package app.aturan.autotrack.net

import app.aturan.autotrack.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Result of one HTTPS call. [Offline] means the server was never reached. */
sealed interface HttpResult {
    data class Ok(val code: Int, val body: JSONObject) : HttpResult
    data class Error(val code: Int, val status: String, val message: String) : HttpResult
    data object Offline : HttpResult
}

/**
 * Talks to the Aturan web app over HTTPS. Plain HttpURLConnection and org.json, which are part of
 * Android, so the app needs no extra network libraries.
 */
class AturanApi(private val baseUrl: String = BuildConfig.API_BASE_URL) {

    suspend fun request(
        method: String,
        path: String,
        body: JSONObject? = null,
        accessToken: String? = null,
        deviceId: String? = null,
    ): HttpResult = withContext(Dispatchers.IO) {
        val url = URL(baseUrl.trimEnd('/') + path)
        require(url.protocol == "https" || url.host == "10.0.2.2" || url.host == "localhost") { "HTTPS only" }
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.useCaches = false
            conn.setRequestProperty("Accept", "application/json")
            conn.setRequestProperty("User-Agent", "AturanAutoTrack/${BuildConfig.VERSION_NAME} Android")
            accessToken?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
            deviceId?.let { conn.setRequestProperty("X-Aturan-Device", it) }
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
            val json = try { JSONObject(text) } catch (_: Exception) { JSONObject() }
            if (code in 200..299) {
                HttpResult.Ok(code, json)
            } else {
                HttpResult.Error(code, json.optString("status", "error"), json.optString("message", "Aturan returned an error ($code)."))
            }
        } catch (_: IOException) {
            HttpResult.Offline
        } finally {
            conn.disconnect()
        }
    }
}
