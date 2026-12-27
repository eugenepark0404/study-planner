package app.studyplanner

import android.content.Context
import android.util.Base64
import androidx.core.content.edit
import org.json.JSONObject
import java.security.SecureRandom

/** What the app remembers between runs. */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("planner", Context.MODE_PRIVATE)

    /** Proves to the server which phone this is. Made here, and replaced on signing out. */
    val secret: String
        get() = prefs.getString("secret", null) ?: ByteArray(32).let {
            SecureRandom().nextBytes(it)
            Base64.encodeToString(it, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        }.also { prefs.edit(commit = true) { putString("secret", it) } }

    /** Whether the server knows this phone. */
    var registered: Boolean
        get() = prefs.getBoolean("registered", false)
        set(value) = prefs.edit { putBoolean("registered", value) }

    var state: State?
        get() = prefs.getString("state", null)?.let { State(JSONObject(it)) }
        set(value) = prefs.edit { putString("state", value?.json?.toString()) }

    /** The start of the pomodoro phase that was last announced. */
    var phase: Long
        get() = prefs.getLong("phase", 0)
        set(value) = prefs.edit { putLong("phase", value) }

    /** Reminders already shown. */
    val seen: Set<String> get() = prefs.getStringSet("seen", null) ?: emptySet()

    fun see(keys: List<String>) {
        if (keys.isEmpty()) return
        val old = System.currentTimeMillis() - 2 * 86_400_000L
        prefs.edit { putStringSet("seen", seen.filter { it.substringAfterLast('@').toLong() > old }.toSet() + keys) }
    }

    /** Whether a Blackboard notice is new here. The list from the server is short, so only its ids are kept. */
    fun fresh(notices: List<State.Notice>): List<State.Notice> {
        val known = prefs.getStringSet("notices", null) ?: emptySet()
        prefs.edit(commit = true) { putStringSet("notices", notices.map { it.id }.toSet()) }
        return notices.filter { it.id !in known }
    }

    /** Whether apps close during focus time. */
    var lock: Boolean
        get() = prefs.getBoolean("lock", true)
        set(value) = prefs.edit { putBoolean("lock", value) }

    /** The apps the user keeps open; null before the first choice. */
    var open: Set<String>?
        get() = prefs.getStringSet("open", null)
        set(value) = prefs.edit { putStringSet("open", value) }

    /** Signing out. How this phone locks its apps stays. */
    fun clear() {
        val keepLock = lock
        val keepOpen = open
        prefs.edit(commit = true) {
            clear()
            putBoolean("lock", keepLock)
            putStringSet("open", keepOpen)
        }
    }
}
