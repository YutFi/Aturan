package app.aturan.autotrack.core

/**
 * The words and patterns the detector uses. Kept as data, not code, so they can be changed or
 * extended (for a new bank's wording) without touching the detector itself.
 * Matching is case-insensitive.
 */
data class ParsingRules(
    /** Money leaving: spending, payments, transfers out, withdrawals. */
    val debitWords: List<String> = listOf(
        "spent", "paid", "payment of", "payment to", "payment made", "payment successful", "purchase", "purchased",
        "debited", "charged", "deducted", "withdrawn", "withdrawal", "transferred", "transfer of", "transfer to",
        "sent", "transaction of", "transaction at", "transaction approved", "transaction successful", "used at",
        "used for", "auto debit", "auto-debit", "duitnow", "qr payment", "pay to", "card transaction",
        // Malay
        "dibayar", "pembayaran", "dipindahkan", "pindahan", "pengeluaran", "belian", "ditolak dari",
    ),
    /** Money arriving: received, refunds, deposits. */
    val creditWords: List<String> = listOf(
        "received", "credited", "refund", "refunded", "reversal", "reversed", "incoming", "deposit", "deposited",
        "has been added", "has been credited", "cashback credited",
        // Malay
        "diterima", "dikreditkan", "bayaran balik", "masuk",
    ),
    /** Moving money into your own wallet. */
    val topUpWords: List<String> = listOf("top up", "top-up", "topup", "topped up", "reload", "reloaded", "tambah nilai"),
    /** A payment that did not go through. */
    val failedWords: List<String> = listOf("declined", "failed", "unsuccessful", "rejected", "cancelled", "canceled", "gagal", "dibatalkan"),
    /** Marketing. */
    val promoWords: List<String> = listOf(
        "win", "winner", "cashback up to", "voucher", "promo", "promotion", "promo code", "lucky draw", "claim now",
        "claim your", "reward points", "bonus points", "redeem", "limited time", "exclusive offer", "special offer",
        "sign up", "apply now", "t&c apply", "giveaway", "free gift", "% off",
    ),
    /** Words that introduce the shop or person, in order of preference. */
    val merchantLeads: List<String> = listOf("at", "to", "from", "di", "kepada", "daripada", "merchant:", "payee:", "recipient:"),
)
