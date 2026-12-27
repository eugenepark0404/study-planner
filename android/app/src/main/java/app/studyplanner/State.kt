package app.studyplanner

import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId

/** What the server last said. Everything the alarms need works from this, offline too. */
class State(val json: JSONObject) {
    class Running(val id: String, val title: String, val start: Long, val focus: Long, val rest: Long) {
        val pomodoro get() = focus > 0 && rest > 0

        /** Whether it is focus time at `now`, and when that changes. */
        fun phase(now: Long): Phase {
            val cycle = focus + rest
            val at = maxOf(0, now - start) % cycle
            val begin = maxOf(now, start) - at
            return if (at < focus) Phase(true, begin, begin + focus) else Phase(false, begin + focus, begin + cycle)
        }
    }

    class Phase(val focus: Boolean, val from: Long, val until: Long)

    /** Time in which distracting apps stay closed, by this phone's clock. No end without breaks. */
    class Focus(val from: Long, val until: Long?)

    fun focus(now: Long): Focus? {
        val r = running ?: return null
        if (!r.pomodoro) return Focus(r.start - offset, null)
        val phase = r.phase(now + offset)
        return if (phase.focus) Focus(phase.from - offset, phase.until - offset) else null
    }

    class Reminder(val key: String, val title: String, val date: String, val minute: Int, val at: Long, val start: Long)

    /** Something new on Blackboard. */
    class Notice(val id: String, val kind: String, val course: String, val title: String, val url: String?)

    val notices: List<Notice> = json.optJSONArray("notices")?.let { list ->
        (0 until list.length()).map { list.getJSONObject(it) }.map {
            Notice(it.getString("id"), it.getString("kind"), it.getString("course"), it.getString("title"), if (it.isNull("url")) null else it.getString("url"))
        }
    } ?: emptyList()

    val running: Running? = json.optJSONObject("running")?.let {
        Running(
            it.getString("id"),
            it.optString("title"),
            it.getLong("start"),
            it.optLong("focus") * MINUTE,
            it.optLong("rest") * MINUTE,
        )
    }

    /** The server's clock minus this phone's. */
    val offset: Long get() = json.optLong("offset")

    fun reminders(zone: ZoneId): List<Reminder> {
        if (json.isNull("remind")) return emptyList()
        val before = json.getLong("remind") * MINUTE
        val items = json.getJSONArray("items")
        return (0 until items.length()).map { items.getJSONObject(it) }.map {
            val minute = it.getInt("start")
            val date = it.getString("date")
            val start = LocalDate.parse(date).atTime(minute / 60, minute % 60).atZone(zone).toInstant().toEpochMilli()
            Reminder("${it.getString("id")}@$start", it.getString("title"), date, minute, start - before, start)
        }.sortedBy { it.at }
    }

    companion object {
        const val MINUTE = 60_000L

        /** A reminder is still useful this long after the start, for example when the phone was just turned on. */
        private const val GRACE = 5 * MINUTE

        fun due(all: List<Reminder>, seen: Set<String>, now: Long) =
            all.filter { it.at <= now && now < it.start + GRACE && it.key !in seen }

        fun next(all: List<Reminder>, now: Long): Long? = all.firstOrNull { it.at > now }?.at
    }
}
