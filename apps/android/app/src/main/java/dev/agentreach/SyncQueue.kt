package dev.agentreach

import android.content.Context
import android.database.sqlite.SQLiteException
import androidx.room.*
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.UUID
import kotlinx.serialization.Serializable

@Serializable
data class SyncBody(val baseRevision: String?, val profile: Profile)

// No duplicate profile or bearer token is held by the queue or scheduler.
@Entity(
    foreignKeys = [ForeignKey(entity = Entry::class, parentColumns = ["revisionId"],
        childColumns = ["revisionId"], onDelete = ForeignKey.CASCADE)],
    indices = [Index("revisionId")]
)
data class PendingSync(
    @PrimaryKey val id: String,
    val profileId: String,
    val revisionId: String,
    val baseRevision: String?,
    val validated: Boolean = false
) {
    fun body(json: String): SyncBody {
        require(id.matches(Regex("[A-Za-z0-9_-]{1,80}")))
        require(profileId.matches(Regex("[A-Za-z0-9_-]{1,80}")))
        require(baseRevision == null || baseRevision.isNotBlank() && baseRevision.length <= 80)
        val p = decode(json)
        require(!p.isDemo && p.revisionId == revisionId)
        return SyncBody(baseRevision, p)
    }
}

@Dao
abstract class SyncQueue {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    protected abstract suspend fun add(operation: PendingSync)

    @Query("SELECT * FROM PendingSync WHERE id=:id")
    abstract suspend fun pending(id: String): PendingSync?

    @Query("DELETE FROM PendingSync WHERE id=:id")
    abstract suspend fun revoke(id: String)

    @Query("SELECT json FROM Entry WHERE revisionId=:revisionId")
    protected abstract suspend fun source(revisionId: String): String

    @Query("UPDATE PendingSync SET validated=1 WHERE id=:id")
    protected abstract suspend fun markReady(id: String)

    @Transaction
    open suspend fun stage(op: PendingSync) {
        require(!op.validated)
        op.body(source(op.revisionId))
        add(op)
        require(pending(op.id)?.copy(validated=false) == op)
    }

    @Transaction
    open suspend fun validate(id: String): Boolean {
        val item = pending(id) ?: return false
        item.body(source(item.revisionId))
        markReady(id)
        return true
    }

    @Transaction
    open suspend fun ready(id: String): SyncBody? {
        val op = pending(id)?.takeIf { it.validated } ?: return null
        return op.body(source(op.revisionId))
    }
}

/** Call only from an explicit sync action. No camera, account or transport work runs here. */
suspend fun stageLocalSync(
    context: Context, queue: SyncQueue, profileId: String, revisionId: String,
    baseRevision: String?, userConfirmed: Boolean, operationId: String = UUID.randomUUID().toString()
): String {
    require(userConfirmed)
    queue.stage(PendingSync(operationId,profileId,revisionId,baseRevision))
    val request = OneTimeWorkRequestBuilder<PrepareSync>()
        .setInputData(workDataOf("operation" to operationId))
        .build()
    WorkManager.getInstance(context.applicationContext)
        .enqueueUniqueWork("prepare-$operationId",ExistingWorkPolicy.KEEP,request)
    return operationId
}

class PrepareSync(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val id = inputData.getString("operation") ?: return Result.failure()
        val db = Room.databaseBuilder(applicationContext,Store::class.java,"measurements.db").build()
        return try {
            // Already revoked/deleted is a successful no-op.
            db.queue().validate(id)
            Result.success()
        } catch (_: SQLiteException) {
            if (runAttemptCount < 3) Result.retry() else Result.failure()
        } catch (_: IllegalArgumentException) {
            Result.failure()
        } finally {
            db.close()
        }
    }
}
