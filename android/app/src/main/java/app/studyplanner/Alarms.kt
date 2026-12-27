package app.studyplanner

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.ZoneId

/** Shows notifications and sets the phone's own alarms, so they ring with the screen off and offline. */
class Alarms(private val context: Context) {
    private val store = Store(context)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val notifications = NotificationManagerCompat.from(context)

    init {
        val channels = listOf(
            NotificationChannel(REMINDERS, "일정 알림", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(PHASES, "집중·휴식 알림", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(NEWS, "Blackboard", NotificationManager.IMPORTANCE_HIGH),
            NotificationChannel(TIMER, "진행 중인 타이머", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) },
        )
        for (channel in channels) channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        notifications.createNotificationChannels(channels)
    }

    /** Takes a new state from the server. */
    fun update(json: JSONObject) = synchronized(LOCK) {
        val now = System.currentTimeMillis()
        val next = State(json)
        val known = store.state?.reminders(zone())?.map { it.key }?.toSet() ?: emptySet()
        val due = State.due(next.reminders(zone()), store.seen, now)
        // Something planned for right now needs no reminder; one that was already waiting does.
        due.filter { it.key in known }.forEach(::showReminder)
        store.see(due.map { it.key })
        // A timer that was just started, here or on the computer, is not a phase change.
        if (next.running?.id != store.state?.running?.id) store.phase = phaseStart(next, now)
        store.state = next
        store.fresh(next.notices).forEach(::showNotice)
        refresh()
    }

    /** Shows what is due and sets the next alarms. Safe to call at any time. */
    fun refresh(): Unit = synchronized(LOCK) {
        ring()
        LockService.check()
    }

    private fun ring() {
        val state = store.state
        val now = System.currentTimeMillis()

        val reminders = state?.reminders(zone()) ?: emptyList()
        val due = State.due(reminders, store.seen, now)
        due.forEach(::showReminder)
        store.see(due.map { it.key })
        set(REMINDER_ALARM, State.next(reminders, now))

        val running = state?.running
        if (running == null) {
            notifications.cancel(TIMER_ID)
            notifications.cancel(PHASE_ID)
            set(PHASE_ALARM, null)
            return
        }
        if (!running.pomodoro) {
            showTimer(running.title.ifEmpty { "공부 중" }, null, running.start - state.offset, false)
            set(PHASE_ALARM, null)
            return
        }
        val phase = running.phase(now + state.offset)
        val until = phase.until - state.offset
        if (phase.from != store.phase) {
            store.phase = phase.from
            showPhase(phase.focus, until - now)
        }
        showTimer(running.title.ifEmpty { "뽀모도로" }, if (phase.focus) "집중" else "휴식", until, true)
        set(PHASE_ALARM, until)
    }

    /** Signed out: nothing may ring any more. */
    fun clear() = synchronized(LOCK) {
        store.clear()
        set(REMINDER_ALARM, null)
        set(PHASE_ALARM, null)
        notifications.cancelAll()
        LockService.check()
    }

    private fun zone() = ZoneId.systemDefault()

    private fun phaseStart(state: State, now: Long) =
        state.running?.takeIf { it.pomodoro }?.phase(now + state.offset)?.from ?: 0

    private fun set(code: Int, at: Long?) {
        val pending = PendingIntent.getBroadcast(
            context, code, Intent(context, AlarmReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        when {
            at == null -> alarms.cancel(pending)
            // Phases can be minutes apart. Only this kind is never delayed while the phone sleeps.
            code == PHASE_ALARM -> alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, open("?view=timer")), pending)
            else -> alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
        }
    }

    private fun open(query: String) = PendingIntent.getActivity(
        context, 0,
        Intent(context, MainActivity::class.java).setAction(Intent.ACTION_VIEW).setData(Uri.parse("planner-view:$query"))
            .putExtra(MainActivity.QUERY, query),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun base(channel: String, query: String) = NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(context.getColor(R.color.accent))
        .setContentIntent(open(query))
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

    private fun showReminder(r: State.Reminder) {
        val hour = r.minute / 60
        val time = "%s %d:%02d".format(if (hour < 12) "오전" else "오후", (hour + 11) % 12 + 1, r.minute % 60)
        show(
            r.key.hashCode(),
            base(REMINDERS, "?view=day&date=${r.date}").setContentTitle(r.title).setContentText(time)
                .setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true).setWhen(r.start).setShowWhen(false),
        )
    }

    private fun showNotice(n: State.Notice) {
        val kind = when (n.kind) {
            "announcement" -> "공지"
            "assignment" -> "과제"
            "material" -> "강의자료"
            "grade" -> "성적"
            else -> null
        }
        val builder = base(NEWS, "").setContentTitle(if (kind == null) "Blackboard" else "$kind · ${n.course}")
            .setContentText(n.title).setStyle(NotificationCompat.BigTextStyle().bigText(n.title))
            .setCategory(NotificationCompat.CATEGORY_SOCIAL).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
        if (n.url != null)
            builder.setContentIntent(
                PendingIntent.getActivity(
                    context, 0, Intent(Intent.ACTION_VIEW, Uri.parse(n.url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
        show(n.id.hashCode(), builder)
    }

    private fun showPhase(focus: Boolean, lasts: Long) = show(
        PHASE_ID,
        base(PHASES, "?view=timer").setContentTitle(if (focus) "다시 집중할 시간이에요" else "휴식 시간이에요")
            .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true).setTimeoutAfter(maxOf(lasts, 1000)),
    )

    private fun showTimer(title: String, text: String?, at: Long, down: Boolean) = show(
        TIMER_ID,
        base(TIMER, "?view=timer").setContentTitle(title).setContentText(text)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH).setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
            .setWhen(at).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(down),
    )

    @SuppressLint("MissingPermission") // allowed() checks it
    private fun show(id: Int, builder: NotificationCompat.Builder) {
        if (!allowed(context)) return
        notifications.notify(id, builder.build())
    }

    companion object {
        private val LOCK = Any()
        private const val REMINDERS = "reminders"
        private const val PHASES = "phases"
        private const val NEWS = "blackboard"
        private const val TIMER = "timer"
        private const val REMINDER_ALARM = 1
        private const val PHASE_ALARM = 2
        private const val TIMER_ID = 1
        private const val PHASE_ID = 2

        fun allowed(context: Context): Boolean {
            val granted = android.os.Build.VERSION.SDK_INT < 33 ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            return granted && NotificationManagerCompat.from(context).areNotificationsEnabled()
        }
    }
}
