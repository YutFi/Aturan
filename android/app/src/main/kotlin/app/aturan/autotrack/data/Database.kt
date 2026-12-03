package app.aturan.autotrack.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Update
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

object Status {
    const val PENDING = "PENDING"           // waiting to be sent
    const val SYNCED = "SYNCED"             // saved in Aturan
    const val DUPLICATE = "DUPLICATE"       // Aturan already had it
    const val LOCAL_DUPLICATE = "LOCAL_DUPLICATE" // same notification seen twice on this phone, not sent again
    const val NEEDS_REVIEW = "NEEDS_REVIEW" // Aturan wasn't sure; the person should check it
    const val FAILED = "FAILED"             // Aturan refused it; can be retried
}

/**
 * One payment notification. The text is stored only encrypted, only while it still has to be
 * sent or reviewed, and is wiped as soon as Aturan has saved it.
 */
@Entity(
    tableName = "captured",
    indices = [Index(value = ["idempotencyKey"], unique = true), Index("status"), Index("fingerprint")],
)
data class CapturedTransaction(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val idempotencyKey: String,
    val fingerprint: String,
    val packageName: String,
    val appName: String,
    val postedAt: Long,
    val encryptedText: String?,
    val amount: String?,
    val currency: String?,
    val merchant: String?,
    val entryType: String,
    val reference: String?,
    val confidence: String,
    val status: String,
    val corrected: Boolean = false,
    val serverMessage: String? = null,
    val expenseId: String? = null,
    val attempts: Int = 0,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

/** An app that has posted at least one payment notification, and whether the person muted it. */
@Entity(tableName = "sources")
data class PaymentSource(
    @PrimaryKey val packageName: String,
    val appName: String,
    val muted: Boolean = false,
    val lastSeenAt: Long = System.currentTimeMillis(),
)

data class StatusCount(val status: String, val n: Int)

@Dao
interface CapturedDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(item: CapturedTransaction): Long

    @Update
    suspend fun update(item: CapturedTransaction)

    @Query("SELECT * FROM captured WHERE id = :id")
    suspend fun get(id: Long): CapturedTransaction?

    @Query("SELECT COUNT(*) FROM captured WHERE idempotencyKey = :key")
    suspend fun countKey(key: String): Int

    @Query("SELECT COUNT(*) FROM captured WHERE fingerprint = :fingerprint AND postedAt >= :since AND status != 'LOCAL_DUPLICATE'")
    suspend fun countRecentFingerprint(fingerprint: String, since: Long): Int

    @Query("SELECT * FROM captured WHERE status = 'PENDING' ORDER BY postedAt LIMIT :limit")
    suspend fun pending(limit: Int): List<CapturedTransaction>

    @Query("SELECT COUNT(*) FROM captured WHERE status = 'PENDING'")
    suspend fun pendingCount(): Int

    @Query("SELECT * FROM captured ORDER BY postedAt DESC LIMIT 300")
    fun observeRecent(): Flow<List<CapturedTransaction>>

    @Query("SELECT status, COUNT(*) AS n FROM captured GROUP BY status")
    fun observeCounts(): Flow<List<StatusCount>>

    @Query("SELECT expenseId FROM captured WHERE status = 'SYNCED' AND expenseId IS NOT NULL ORDER BY updatedAt DESC LIMIT 100")
    suspend fun recentExpenseIds(): List<String>

    @Query("DELETE FROM captured WHERE expenseId = :expenseId")
    suspend fun deleteByExpenseId(expenseId: String)

    @Query("DELETE FROM captured WHERE id = :id")
    suspend fun delete(id: Long)

    /** History is kept for 30 days (without text). Failed items for 7 days. */
    @Query("DELETE FROM captured WHERE (status IN ('SYNCED','DUPLICATE','LOCAL_DUPLICATE') AND updatedAt < :syncedBefore) OR (status = 'FAILED' AND updatedAt < :failedBefore)")
    suspend fun purge(syncedBefore: Long, failedBefore: Long)

    @Query("DELETE FROM captured")
    suspend fun clear()
}

@Dao
interface SourceDao {
    @Query("SELECT * FROM sources ORDER BY appName")
    fun observeAll(): Flow<List<PaymentSource>>

    @Query("SELECT * FROM sources WHERE packageName = :pkg")
    suspend fun get(pkg: String): PaymentSource?

    @Upsert
    suspend fun upsert(source: PaymentSource)

    @Query("DELETE FROM sources")
    suspend fun clear()
}

@Database(entities = [CapturedTransaction::class, PaymentSource::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun captured(): CapturedDao
    abstract fun sources(): SourceDao

    companion object {
        fun build(context: Context): AppDatabase =
            Room.databaseBuilder(context, AppDatabase::class.java, "autotrack.db").build()
    }
}
