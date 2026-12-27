package app.studyplanner

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object Sync {
    private val worker = Executors.newSingleThreadExecutor()

    fun later(context: Context) {
        val app = context.applicationContext
        worker.execute { now(app) }
    }

    /** Fetches the plan and the timer and updates the alarms. Call off the main thread. False when it should be tried again. */
    @Synchronized
    fun now(context: Context, google: Boolean = false): Boolean {
        val store = Store(context)
        if (!store.registered) return true
        return try {
            val sent = System.currentTimeMillis()
            val (code, body) = request(store, "GET", if (google) "?google=true" else "", null)
            // Signed out while this was on its way.
            if (!store.registered) return true
            when (code) {
                200 -> {
                    val json = JSONObject(body)
                    val here = if (google) System.currentTimeMillis() else (sent + System.currentTimeMillis()) / 2
                    Alarms(context).update(json.put("offset", json.getLong("now") - here))
                    true
                }
                // Removed on the server; opening the app registers it again.
                401 -> {
                    Alarms(context).clear()
                    true
                }
                else -> false
            }
        } catch (e: Exception) {
            Log.w("Planner", "sync: $e")
            false
        }
    }

    fun newToken(context: Context, token: String) {
        val store = Store(context)
        if (!store.registered) return
        try {
            request(store, "PATCH", "", JSONObject().put("token", token))
        } catch (e: Exception) {
            // Opening the app sends it again.
            Log.w("Planner", "token: $e")
        }
    }

    private fun request(store: Store, method: String, query: String, body: JSONObject?): Pair<Int, String> {
        val connection = URL("${BuildConfig.SITE}/api/device$query").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 10_000
            connection.readTimeout = if (query.isEmpty()) 10_000 else 60_000
            connection.setRequestProperty("Authorization", "Device ${store.secret}")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = connection.responseCode
            val stream = if (code < 400) connection.inputStream else connection.errorStream
            return code to (stream?.bufferedReader()?.use { it.readText() } ?: "")
        } finally {
            connection.disconnect()
        }
    }

    /** The address pushes are sent to; null without Firebase or Google Play services. */
    fun pushToken(context: Context, done: (String?) -> Unit) {
        if (FirebaseApp.getApps(context).isEmpty()) return done(null)
        FirebaseMessaging.getInstance().token.addOnCompleteListener { done(if (it.isSuccessful) it.result else null) }
    }
}

/** A change was made on another device. */
class PushService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        if (!Sync.now(this)) SyncJob.soon(this)
    }

    override fun onNewToken(token: String) = Sync.newToken(this, token)
}

/** Alarms, and the moments Android forgets them. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Alarms(context).refresh()
        if (intent.action != null) SyncJob.soon(context)
    }
}

/** Looks for changes now and then, in case a push was missed. */
class SyncJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            val ok = Sync.now(this, google = params.jobId == REGULAR)
            jobFinished(params, !ok)
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val REGULAR = 1
        private const val SOON = 2

        private fun job(context: Context, id: Int) = JobInfo.Builder(id, ComponentName(context, SyncJob::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)

        fun regularly(context: Context) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            if (scheduler.getPendingJob(REGULAR) == null)
                scheduler.schedule(job(context, REGULAR).setPeriodic(3 * 3_600_000L).setPersisted(true).build())
        }

        fun soon(context: Context) {
            if (Store(context).registered) context.getSystemService(JobScheduler::class.java).schedule(job(context, SOON).build())
        }

        fun stop(context: Context) = context.getSystemService(JobScheduler::class.java).cancelAll()
    }
}
