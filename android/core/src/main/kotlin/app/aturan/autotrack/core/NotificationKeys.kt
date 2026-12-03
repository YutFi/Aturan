package app.aturan.autotrack.core

import java.security.MessageDigest
import java.util.Base64

object NotificationKeys {
    /**
     * Idempotency key for one notification: the same notification posted again or updated with
     * the same text gives the same key, so it is uploaded once. Built from a hash, so the key
     * itself reveals nothing about the text.
     */
    fun idempotencyKey(packageName: String, notificationKey: String, text: String): String {
        val normalised = text.trim().replace(Regex("\\s+"), " ").lowercase()
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("$packageName|$notificationKey|$normalised".toByteArray(Charsets.UTF_8))
        return "an_" + Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
    }

    /** Fingerprint of the text alone, to spot the same payment posted twice in a short time. */
    fun contentFingerprint(packageName: String, text: String): String {
        val normalised = text.trim().replace(Regex("\\s+"), " ").lowercase()
        val digest = MessageDigest.getInstance("SHA-256").digest("$packageName|$normalised".toByteArray(Charsets.UTF_8))
        return Base64.getUrlEncoder().withoutPadding().encodeToString(digest).take(32)
    }
}
