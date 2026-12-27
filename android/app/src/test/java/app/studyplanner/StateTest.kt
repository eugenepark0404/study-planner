package app.studyplanner

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneId

class StateTest {
    private val seoul = ZoneId.of("Asia/Seoul")
    private fun ms(iso: String) = Instant.parse(iso).toEpochMilli()

    @Test
    fun phasesFollowFromTheStart() {
        val start = ms("2026-12-24T01:00:00Z")
        val r = State(JSONObject("""{"running":{"id":"a","title":"","start":$start,"focus":25,"rest":5},"remind":null,"items":[]}""")).running!!
        fun at(minutes: Double) = r.phase(start + (minutes * 60_000).toLong()).let { Triple(it.focus, (it.from - start) / 60_000, (it.until - start) / 60_000) }
        assertEquals(Triple(true, 0L, 25L), at(0.0))
        assertEquals(Triple(true, 0L, 25L), at(24.99))
        assertEquals(Triple(false, 25L, 30L), at(25.0))
        assertEquals(Triple(true, 30L, 55L), at(30.0))
        assertEquals(Triple(false, 55L, 60L), at(57.5))
        // The phone's clock may be a little behind the start.
        assertEquals(Triple(true, 0L, 25L), at(-0.1))
    }

    @Test
    fun plainTimerHasNoPhases() {
        val s = State(JSONObject("""{"running":{"id":"a","title":"수학","start":1,"focus":null,"rest":null},"remind":10,"items":[]}"""))
        assertEquals(false, s.running!!.pomodoro)
        assertNull(State(JSONObject("""{"running":null,"remind":10,"items":[]}""")).running)
    }

    @Test
    fun appsCloseOnlyInFocusTime() {
        val start = ms("2026-12-24T01:00:00Z")
        fun state(running: String) = State(JSONObject("""{"offset":2000,"running":$running,"remind":null,"items":[]}"""))
        val pomodoro = state("""{"id":"a","title":"","start":$start,"focus":25,"rest":5}""")
        // This phone is two seconds behind the server.
        val here = start - 2000
        assertEquals(here + 25 * 60_000, pomodoro.focus(here)!!.until)
        assertEquals(here, pomodoro.focus(here + 25 * 60_000 - 1)!!.from)
        assertNull(pomodoro.focus(here + 25 * 60_000))
        assertNull(pomodoro.focus(here + 30 * 60_000 - 1))
        assertEquals(here + 30 * 60_000, pomodoro.focus(here + 30 * 60_000)!!.from)

        val plain = state("""{"id":"a","title":"","start":$start,"focus":null,"rest":null}""")
        assertEquals(here, plain.focus(here + 90 * 60_000)!!.from)
        assertNull(plain.focus(here)!!.until)
        assertNull(state("null").focus(here))
    }

    @Test
    fun remindersComeBeforeTheStart() {
        val json = """{"running":null,"remind":10,"items":[
            {"id":"b","title":"둘","date":"2026-12-25","start":0},{"id":"a","title":"하나","date":"2026-12-24","start":545}]}"""
        val all = State(JSONObject(json)).reminders(seoul)
        assertEquals(listOf("하나", "둘"), all.map { it.title })
        assertEquals(ms("2026-12-23T23:55:00Z"), all[0].at)
        assertEquals(ms("2026-12-24T14:50:00Z"), all[1].at)

        val now = ms("2026-12-23T23:55:00Z")
        assertEquals(listOf("하나"), State.due(all, emptySet(), now).map { it.title })
        assertTrue(State.due(all, setOf(all[0].key), now).isEmpty())
        assertTrue(State.due(all, emptySet(), now - 1).isEmpty())
        assertTrue(State.due(all, emptySet(), all[0].start + 5 * 60_000).isEmpty())
        assertEquals(all[1].at, State.next(all, now))
        assertNull(State.next(all, all[1].at))
        assertTrue(State(JSONObject(json.replace("\"remind\":10", "\"remind\":null"))).reminders(seoul).isEmpty())
    }
}
