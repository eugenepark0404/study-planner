package app.studyplanner

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager
import android.view.Gravity
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.Chronometer
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher

/** Which apps stay open during focus time. */
class Lock(private val context: Context) {
    private val store = Store(context)
    private val packages: PackageManager = context.packageManager

    /** The focus time that keeps apps closed right now; null when everything may open. */
    fun focus(): State.Focus? = if (store.lock) store.state?.focus(System.currentTimeMillis()) else null

    /** Whether the user turned the service on in the phone's settings. */
    fun permitted() = context.getSystemService(AccessibilityManager::class.java)
        .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
        .any { it.resolveInfo.serviceInfo.packageName == context.packageName }

    fun launchable(): List<ApplicationInfo> =
        packages.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { it.activityInfo.applicationInfo }.distinctBy { it.packageName }

    /** Calls, messages, alarms, the home screen, the keyboard and the phone's settings can never be closed. */
    fun always(): Set<String> = buildSet {
        add(context.packageName)
        context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage?.let(::add)
        Telephony.Sms.getDefaultSmsPackage(context)?.let(::add)
        addAll(handlers(Intent(Intent.ACTION_DIAL, Uri.parse("tel:")), system = true))
        addAll(handlers(Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI), system = true))
        addAll(handlers(Intent(Settings.ACTION_SETTINGS), system = true))
        addAll(handlers(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)))
        // Also alarm apps the user installed: they must be able to ring.
        addAll(handlers(Intent(AlarmClock.ACTION_SET_ALARM)))
        addAll(context.getSystemService(InputMethodManager::class.java).enabledInputMethodList.map { it.packageName })
        addAll(SAFETY)
    }

    /** Other apps the user keeps open. Until something is chosen: tools without distractions. */
    fun chosen(): Set<String> = store.open ?: (
        handlers(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_CALCULATOR)) +
            handlers(Intent(MediaStore.ACTION_IMAGE_CAPTURE), system = true) + TOOLS
        )

    fun choose(name: String, open: Boolean) {
        store.open = if (open) chosen() + name else chosen() - name
    }

    /** Parts of Android without an icon, such as permission questions, are not apps to close. */
    fun closes(name: String) =
        packages.getLaunchIntentForPackage(name) != null && name !in always() && name !in chosen()

    private fun handlers(intent: Intent, system: Boolean = false): Set<String> =
        packages.queryIntentActivities(intent, 0).map { it.activityInfo.applicationInfo }
            .filter { !system || it.flags and ApplicationInfo.FLAG_SYSTEM != 0 }.map { it.packageName }.toSet()

    companion object {
        private val SAFETY = setOf("com.google.android.apps.safetyhub", "com.sec.android.app.safetyassistance", "com.samsung.android.incallui")
        private val TOOLS = setOf(
            "com.sec.android.app.popupcalculator",
            "com.samsung.android.spay",
            "com.google.android.apps.walletnfcrel",
            "com.google.android.apps.authenticator2",
            "com.azure.authenticator",
        )
    }
}

/** Hears from Android which app comes to the front. It cannot see what is on the screen. */
class LockService : AccessibilityService() {
    /** The app in front. */
    private var front: String? = null

    override fun onServiceConnected() {
        current = this
    }

    override fun onUnbind(intent: Intent?): Boolean {
        current = null
        return super.onUnbind(intent)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        val name = event.packageName?.toString() ?: return
        // Keyboards, the notification shade and floating windows are not an app being opened.
        if (!isActivity(name, event.className?.toString() ?: return)) return
        front = name
        enforce()
    }

    override fun onInterrupt() = Unit

    private fun isActivity(name: String, type: String) = try {
        packageManager.getActivityInfo(ComponentName(name, type), 0)
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }

    private fun enforce() {
        val lock = Lock(this)
        val name = front ?: return
        if (lock.focus() == null || !lock.closes(name)) return
        startActivity(
            Intent(this, BlockActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION),
        )
    }

    companion object {
        private var current: LockService? = null
        private val main = Handler(Looper.getMainLooper())

        /** The timer or its phase may have changed. */
        fun check() {
            main.post {
                BlockActivity.current?.show()
                current?.enforce()
            }
        }
    }
}

/** Covers an app that is closed during focus time, and leaves by itself when that ends. */
class BlockActivity : Activity() {
    private lateinit var clock: Chronometer

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        val gap = (24 * resources.displayMetrics.density).toInt()
        clock = Chronometer(this).apply {
            textSize = 17f
            setTextColor(getColor(R.color.text))
        }
        setContentView(
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setBackgroundColor(getColor(R.color.background))
                addView(TextView(context).apply {
                    text = "집중 중이에요"
                    textSize = 26f
                    setTextColor(getColor(R.color.text))
                }, wrap(0))
                addView(clock, wrap(gap / 2))
                addView(button("홈으로", ::home), wrap(gap * 2))
                addView(button("타이머 열기") {
                    startActivity(Intent(context, MainActivity::class.java).putExtra(MainActivity.QUERY, "?view=timer").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    finishAndRemoveTask()
                }, wrap(gap / 2))
            },
        )
        if (android.os.Build.VERSION.SDK_INT >= 33)
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::home)
    }

    override fun onStart() {
        super.onStart()
        current = this
        show()
        // The timer may have been stopped elsewhere without this phone hearing of it.
        Sync.later(this)
    }

    override fun onStop() {
        super.onStop()
        clock.stop()
        if (current === this) current = null
        // Left for another app: coming back to the closed one shows this again.
        finishAndRemoveTask()
    }

    fun show() {
        val focus = Lock(this).focus() ?: return finishAndRemoveTask()
        val now = SystemClock.elapsedRealtime() - System.currentTimeMillis()
        clock.isCountDown = focus.until != null
        clock.format = if (focus.until != null) "휴식까지 %s" else "%s"
        clock.base = (focus.until ?: focus.from) + now
        clock.start()
    }

    private fun home() {
        startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    @android.annotation.SuppressLint("GestureBackNavigation")
    @Deprecated("Android 12 and older")
    override fun onBackPressed() = home()

    private fun button(label: String, action: () -> Unit): View = Button(this).apply {
        text = label
        setOnClickListener { action() }
    }

    private fun wrap(top: Int) =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = top }

    companion object {
        var current: BlockActivity? = null
    }
}
