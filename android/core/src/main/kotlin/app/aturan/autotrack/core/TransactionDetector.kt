package app.aturan.autotrack.core

import java.text.Normalizer

enum class EntryType(val wire: String) { EXPENSE("expense"), INCOME("income"), TOPUP("topup") }

enum class Confidence { HIGH, MEDIUM, LOW }

/** What the phone could read from one notification. Never invented: missing parts are null. */
data class Detection(
    val amount: String?,
    val currency: String?,
    val merchant: String?,
    val entryType: EntryType,
    val reference: String?,
    val confidence: Confidence,
)

sealed interface Verdict {
    /** Looks like a one-time code or password. Dropped in memory, never stored. */
    data object Sensitive : Verdict
    /** Not a payment (chat, news, promotions, failed payments). Dropped in memory, never stored. */
    data object NotFinancial : Verdict
    /** A payment notification. Only these are queued and sent to Aturan. */
    data class Financial(val detection: Detection) : Verdict
}

/**
 * Decides, on the phone, whether a notification is a payment. It deliberately errs towards
 * "not financial": a notification only passes when it has both a money amount with a currency
 * and wording that describes money moving. Aturan's server parses the text again and decides
 * what is saved; anything unclear comes back for review rather than being guessed.
 */
class TransactionDetector(private val rules: ParsingRules = ParsingRules()) {

    private fun wordsRegex(words: List<String>): Regex {
        val alternatives = words.sortedByDescending { it.length }.joinToString("|") { w ->
            val escaped = Regex.escape(w)
            // Word boundaries only where the phrase starts or ends with a letter or digit.
            val start = if (w.first().isLetterOrDigit()) "\\b" else ""
            val end = if (w.last().isLetterOrDigit()) "\\b" else ""
            "$start$escaped$end"
        }
        return Regex("(?:$alternatives)", RegexOption.IGNORE_CASE)
    }

    private val debit = wordsRegex(rules.debitWords)
    private val credit = wordsRegex(rules.creditWords)
    private val topUp = wordsRegex(rules.topUpWords)
    private val failed = wordsRegex(rules.failedWords)
    private val promo = wordsRegex(rules.promoWords)

    private val num = """\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?"""
    private val numIdr = """\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?"""
    private val amountPatterns: List<Pair<Regex, String>> = listOf(
        Regex("""\b(?:RM|MYR)\s?($num)(?![\d,])""", RegexOption.IGNORE_CASE) to "MYR",
        Regex("""(?:\bS\$|\bSGD\s?)($num)(?![\d,])""", RegexOption.IGNORE_CASE) to "SGD",
        Regex("""(?:\bUS\$|\bUSD\s?)($num)(?![\d,])""", RegexOption.IGNORE_CASE) to "USD",
        Regex("""(?:\bRp\.?|\bIDR)\s?($numIdr)(?![\d.,])""", RegexOption.IGNORE_CASE) to "IDR",
    )
    private val amountSuffix = Regex("""(?<![\d.,])($num)\s?(MYR|SGD|USD|IDR)\b""", RegexOption.IGNORE_CASE)
    private val balanceBefore = Regex("""\b(?:bal(?:ance)?|baki|available|avail\.?|remaining|outstanding|credit limit|limit|ledger)\b[^.\n]{0,20}$""", RegexOption.IGNORE_CASE)
    private val referencePattern = Regex("""\b(?:ref(?:erence)?(?:\s*no\.?)?|txn\s*id|transaction\s*id|no\.\s*rujukan|rujukan)\s*[:#.]?\s*([A-Za-z0-9-]{4,30})""", RegexOption.IGNORE_CASE)
    private val merchantStop = Regex("""\s+(?:on|using|with|via|ref|reference|for|at|from|to|dated|date|card|acct|account|bal|balance|is|was|has|successful|successfully|approved|completed|berjaya|pada|melalui|menggunakan)\b.*$|[.,;!\n].*$""", RegexOption.IGNORE_CASE)

    private data class Amount(val value: String, val currency: String, val index: Int)

    private fun normalise(text: String): String =
        Normalizer.normalize(text, Normalizer.Form.NFKC)
            .replace('’', '\'').replace('‘', '\'').replace(' ', ' ')
            .replace(Regex("[ \\t]+"), " ")
            .trim()

    private fun cleanNumber(raw: String, currency: String): String? {
        val plain = if (currency == "IDR") raw.replace(".", "").replace(",", ".") else raw.replace(",", "")
        val value = plain.toBigDecimalOrNull() ?: return null
        if (value.signum() <= 0) return null
        return value.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()
    }

    private fun amounts(text: String): List<Amount> {
        val found = mutableListOf<Amount>()
        for ((re, currency) in amountPatterns) {
            re.findAll(text).forEach { m ->
                val before = text.substring(0, m.range.first)
                if (balanceBefore.containsMatchIn(before)) return@forEach
                cleanNumber(m.groupValues[1], currency)?.let { found += Amount(it, currency, m.range.first) }
            }
        }
        amountSuffix.findAll(text).forEach { m ->
            val before = text.substring(0, m.range.first)
            if (balanceBefore.containsMatchIn(before)) return@forEach
            val currency = m.groupValues[2].uppercase()
            cleanNumber(m.groupValues[1], currency)?.let { found += Amount(it, currency, m.range.first) }
        }
        return found.sortedBy { it.index }
    }

    private fun merchant(text: String, amountIndex: Int): String? {
        for (lead in rules.merchantLeads) {
            val re = Regex("""(?:^|[\s,(])${Regex.escape(lead)}\s+([^\n]+)""", RegexOption.IGNORE_CASE)
            for (m in re.findAll(text)) {
                var candidate = m.groupValues[1]
                candidate = merchantStop.replace(candidate, "")
                candidate = candidate.replace(Regex("""^["'(\[]+|["')\].:\-\s]+$"""), "").trim()
                // Skip leads that point at an amount ("to RM50") or a card/account number.
                if (candidate.isEmpty() || candidate.length > 60) continue
                if (Regex("""^(?:RM|MYR|S\$|SGD|US\$|USD|Rp|IDR)?\s?[\d.,]+$""", RegexOption.IGNORE_CASE).matches(candidate)) continue
                if (Regex("""^(?:you|your|anda)\b""", RegexOption.IGNORE_CASE).containsMatchIn(candidate)) continue
                return candidate
            }
        }
        return null
    }

    fun classify(rawText: String): Verdict {
        if (SensitiveFilter.looksSensitive(rawText)) return Verdict.Sensitive
        val text = normalise(rawText)
        if (text.length < 6) return Verdict.NotFinancial

        val found = amounts(text)
        if (found.isEmpty()) return Verdict.NotFinancial

        val isDebit = debit.containsMatchIn(text)
        val isCredit = credit.containsMatchIn(text)
        val isTopUp = topUp.containsMatchIn(text)
        if (!isDebit && !isCredit && !isTopUp) return Verdict.NotFinancial
        if (failed.containsMatchIn(text)) return Verdict.NotFinancial
        // Promotions often mention money ("Spend RM50, win RM10"). Without clear payment wording
        // that a payment happened, treat them as marketing.
        if (promo.containsMatchIn(text) && !Regex("""\b(?:successful|approved|debited|credited|received|berjaya)\b""", RegexOption.IGNORE_CASE).containsMatchIn(text)) {
            return Verdict.NotFinancial
        }

        val entryType = when {
            isTopUp -> EntryType.TOPUP
            isCredit && !isDebit -> EntryType.INCOME
            isCredit && isDebit -> {
                // Whichever word comes first usually describes this message ("Received ... sent by").
                val c = credit.find(text)!!.range.first
                val d = debit.find(text)!!.range.first
                if (c < d) EntryType.INCOME else EntryType.EXPENSE
            }
            else -> EntryType.EXPENSE
        }

        val primary = found.first()
        val distinctAmounts = found.map { it.value to it.currency }.distinct()
        val merchant = merchant(text, primary.index)
        val reference = referencePattern.find(text)?.groupValues?.get(1)

        val confidence = when {
            distinctAmounts.size == 1 && merchant != null -> Confidence.HIGH
            distinctAmounts.size == 1 || merchant != null -> Confidence.MEDIUM
            else -> Confidence.LOW
        }
        return Verdict.Financial(Detection(primary.value, primary.currency, merchant, entryType, reference, confidence))
    }
}
