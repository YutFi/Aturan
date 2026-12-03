package app.aturan.autotrack.core

import java.text.Normalizer

/**
 * Drops one-time codes, passwords and sign-in messages before anything else looks at a
 * notification. Kept in step with lib/android/sensitive.ts on the server, which refuses them too.
 */
object SensitiveFilter {
    private val codeWords = Regex(
        """\b(otp|tac|one[\s-]?time[\s-]?(pass(word|code)?|pin|code)|verification[\s-]?code|security[\s-]?code|auth(entication)?[\s-]?code|login[\s-]?code|passcode|kod[\s-]?(pengesahan|keselamatan|sekali)|kata[\s-]?laluan|password|pin[\s-]?code|secure[\s-]?code|2fa|mfa)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val standaloneCode = Regex("""(?<![\d.,])\b\d{4,8}\b(?![.,]\d)""")
    private val cardEnding = Regex("""(ending|end|xx+|\*+)\s*\d{4}""", RegexOption.IGNORE_CASE)
    private val passwordWords = Regex("""\b(password|kata[\s-]?laluan)\b""", RegexOption.IGNORE_CASE)
    private val passwordContext = Regex("""\b(is|reset|changed|baru)\b|:""", RegexOption.IGNORE_CASE)

    fun looksSensitive(text: String): Boolean {
        val t = Normalizer.normalize(text, Normalizer.Form.NFKC)
        if (!codeWords.containsMatchIn(t)) return false
        if (standaloneCode.containsMatchIn(cardEnding.replace(t, ""))) return true
        return passwordWords.containsMatchIn(t) && passwordContext.containsMatchIn(t)
    }
}
