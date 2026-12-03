package app.aturan.autotrack

import android.app.Application
import app.aturan.autotrack.data.AppDatabase
import app.aturan.autotrack.data.AppSettings
import app.aturan.autotrack.data.Repository
import app.aturan.autotrack.data.SessionStore
import app.aturan.autotrack.service.CaptureProcessor
import app.aturan.autotrack.work.Work

class AturanApp : Application() {
    lateinit var repository: Repository
        private set
    lateinit var processor: CaptureProcessor
        private set

    override fun onCreate() {
        super.onCreate()
        val db = AppDatabase.build(this)
        repository = Repository(this, db, SessionStore(this), AppSettings(this))
        processor = CaptureProcessor(this, repository)
        Work.schedulePeriodic(this)
    }
}

val android.content.Context.app: AturanApp get() = applicationContext as AturanApp
