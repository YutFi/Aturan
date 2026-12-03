package app.aturan.autotrack.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

// Every message here is invented. No real bank data.
class DetectorTest {
    private val detector = TransactionDetector()

    private fun financial(text: String): Detection {
        val v = detector.classify(text)
        assertIs<Verdict.Financial>(v, "expected a payment: $text")
        return v.detection
    }

    @Test fun cardPurchase() {
        val d = financial("RM25.90 spent at Synthetic Cafe using card ending 1234")
        assertEquals("25.90", d.amount)
        assertEquals("MYR", d.currency)
        assertEquals("Synthetic Cafe", d.merchant)
        assertEquals(EntryType.EXPENSE, d.entryType)
        assertEquals(Confidence.HIGH, d.confidence)
    }

    @Test fun moneyReceivedDuitNow() {
        val d = financial("You've received RM1,250.00 from TEST PERSON via DuitNow. Ref: ABC12345")
        assertEquals("1250.00", d.amount)
        assertEquals(EntryType.INCOME, d.entryType)
        assertEquals("TEST PERSON", d.merchant)
        assertEquals("ABC12345", d.reference)
    }

    @Test fun transferOut() {
        val d = financial("Transfer of RM50.00 to SYNTHETIC FRIEND successful.")
        assertEquals("50.00", d.amount)
        assertEquals(EntryType.EXPENSE, d.entryType)
        assertEquals("SYNTHETIC FRIEND", d.merchant)
    }

    @Test fun qrPayment() {
        val d = financial("DuitNow QR payment of RM8.50 to SYNTHETIC NASI LEMAK was successful")
        assertEquals("8.50", d.amount)
        assertEquals("SYNTHETIC NASI LEMAK", d.merchant)
    }

    @Test fun atmWithdrawal() {
        val d = financial("ATM withdrawal of RM200.00 at SYNTHETIC ATM 01")
        assertEquals("200.00", d.amount)
        assertEquals(EntryType.EXPENSE, d.entryType)
    }

    @Test fun ewalletTopUp() {
        assertEquals(EntryType.TOPUP, financial("Reload of RM30.00 to your eWallet successful").entryType)
    }

    @Test fun refund() {
        val d = financial("Refund of RM19.90 from SYNTHETIC SHOP has been credited")
        assertEquals(EntryType.INCOME, d.entryType)
    }

    @Test fun onlinePurchaseOtherCurrencies() {
        assertEquals("SGD", financial("Card purchase S$12.30 at SYNTHETIC SG approved").currency)
        assertEquals("USD", financial("You paid USD 9.99 to SYNTHETIC APP").currency)
        assertEquals("150000.00", financial("Pembayaran Rp150.000 kepada TOKO SINTETIS berjaya").amount)
    }

    @Test fun malayWording() {
        val d = financial("Anda telah dibayar RM75.00 daripada ORANG SINTETIK")
        assertEquals("75.00", d.amount)
    }

    @Test fun ignoresBalanceAmount() {
        val d = financial("RM12.00 debited at SYNTHETIC MART. Available balance RM1,000.00")
        assertEquals("12.00", d.amount)
    }

    @Test fun dropsNonFinancial() {
        for (text in listOf(
            "Hey, are we still on for lunch at 1pm?",
            "Your parcel is out for delivery",
            "Meeting moved to 3pm",
            "Battery at 15%",
            "Mum: can you send me the photos",
            "Get 20% off with promo code SAVE20, spend RM50 now!",
            "Payment of RM20.00 at SYNTHETIC SHOP was declined",
            "Your balance is RM500.00",
        )) {
            assertEquals(Verdict.NotFinancial, detector.classify(text), text)
        }
    }

    @Test fun dropsOneTimeCodes() {
        for (text in listOf(
            "Your Maybank TAC is 483920. Do not share it with anyone.",
            "OTP 123456 for RM25.00 transaction at Synthetic Shop.",
            "Kod pengesahan anda ialah 772211",
            "123456 is your security code",
        )) {
            assertEquals(Verdict.Sensitive, detector.classify(text), text)
        }
    }

    @Test fun keepsWarningLineButNotCode() {
        assertTrue(SensitiveFilter.looksSensitive("Your TAC is 448812"))
        assertIs<Verdict.Financial>(detector.classify("Card ending 4321 used for RM1,234.50 at SYNTHETIC MART. Never share your TAC."))
    }

    @Test fun lowConfidenceWhenUnclear() {
        val d = financial("Payment successful RM10.00 RM12.00")
        assertEquals(Confidence.LOW, d.confidence)
    }

    @Test fun customRulesExtendWording() {
        val custom = TransactionDetector(ParsingRules().let { it.copy(debitWords = it.debitWords + "zapped") })
        assertIs<Verdict.Financial>(custom.classify("RM5.00 zapped at SYNTHETIC KIOSK"))
        assertEquals(Verdict.NotFinancial, TransactionDetector().classify("RM5.00 zapped at SYNTHETIC KIOSK"))
    }

    @Test fun idempotencyKeysAreStable() {
        val a = NotificationKeys.idempotencyKey("com.example.bank", "0|com.example.bank|7|null|10001", "RM5.00  spent at X")
        val b = NotificationKeys.idempotencyKey("com.example.bank", "0|com.example.bank|7|null|10001", "rm5.00 spent at x")
        val c = NotificationKeys.idempotencyKey("com.example.bank", "0|com.example.bank|8|null|10001", "RM5.00 spent at X")
        assertEquals(a, b)
        assertNotEquals(a, c)
        assertTrue(Regex("^[A-Za-z0-9_-]{16,128}$").matches(a))
    }
}
