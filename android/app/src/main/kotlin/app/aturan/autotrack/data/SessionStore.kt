package app.aturan.autotrack.data

import android.content.Context
import app.aturan.autotrack.security.KeystoreCipher
import java.util.UUID

data class Session(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSeconds: Long,
    val deviceId: String,
    val email: String,
    val displayName: String?,
)

/** Sign-in tokens, encrypted with the Keystore key before they are written to disk. */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("aturan_session", Context.MODE_PRIVATE)

    /** Random id for this install, sent at sign-in so Aturan can tell your phones apart. Not a hardware id. */
    val installId: String
        get() = prefs.getString("install_id", null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString("install_id", it).apply()
        }

    @Synchronized
    fun load(): Session? {
        val blob = prefs.getString("session", null) ?: return null
        val plain = KeystoreCipher.decrypt(blob) ?: return null
        val parts = plain.split('\u0000')
        if (parts.size != 6) return null
        return Session(parts[0], parts[1], parts[2].toLongOrNull() ?: 0, parts[3], parts[4], parts[5].ifEmpty { null })
    }

    @Synchronized
    fun save(session: Session) {
        val plain = listOf(
            session.accessToken, session.refreshToken, session.expiresAtEpochSeconds.toString(),
            session.deviceId, session.email, session.displayName ?: "",
        ).joinToString("\u0000")
        prefs.edit().putString("session", KeystoreCipher.encrypt(plain)).putString("last_email", session.email).apply()
    }

    @Synchronized
    fun clear() {
        prefs.edit().remove("session").apply()
    }

    /** Email of the last account signed in on this phone, to keep or wipe the queue on the next sign-in. */
    val lastEmail: String? get() = prefs.getString("last_email", null)
}
