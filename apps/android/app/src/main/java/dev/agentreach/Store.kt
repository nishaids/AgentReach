package dev.agentreach

import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity
data class Entry(@PrimaryKey val revisionId: String, val time: String, val json: String,
                 val burstJson: String? = null)

@Dao
interface History {
    @Insert suspend fun add(item: Entry)
    @Query("SELECT * FROM Entry ORDER BY time DESC") fun observe(): Flow<List<Entry>>
    @Query("DELETE FROM Entry WHERE revisionId = :id") suspend fun remove(id: String)
    @Query("DELETE FROM Entry") suspend fun clear()
}

@Database(entities = [Entry::class, PendingSync::class], version = 3,
    autoMigrations = [AutoMigration(from = 1, to = 2), AutoMigration(from = 2, to = 3)])
abstract class Store : RoomDatabase() {
    abstract fun history(): History
    abstract fun queue(): SyncQueue
}


