package app.studyplanner

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.Switch
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** Turns the app lock on, and chooses the apps that stay open. */
class LockSettingsActivity : Activity() {
    private class App(val name: String, val label: String, val fixed: Boolean)

    private lateinit var lock: Lock
    private lateinit var list: ListView
    private val dp get() = resources.displayMetrics.density

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        lock = Lock(this)
        list = ListView(this).apply {
            divider = null
            clipToPadding = false
            setBackgroundColor(getColor(R.color.background))
        }
        ViewCompat.setOnApplyWindowInsetsListener(list) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(list)
    }

    override fun onResume() {
        super.onResume()
        draw()
    }

    private fun draw() {
        val head = column()
        head.addView(text("앱 잠금", 24f))
        // Loosening the rules is for when the timer is stopped.
        val free = lock.focus() == null
        var apps = emptyList<App>()
        if (!lock.permitted()) {
            head.addView(text("1. 접근성에서 ‘플래너’를 켜 주세요.", 16f))
            head.addView(button("접근성 열기") { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) })
            head.addView(text("2. ‘제한된 설정’이라고 나오면 앱 정보에서 오른쪽 위 ⋮ → ‘제한된 설정 허용’을 누른 뒤 1번을 다시 해 주세요.", 16f))
            head.addView(button("앱 정보 열기") {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
            })
        } else {
            val store = Store(this)
            head.addView(toggle("타이머 중에 앱 잠그기", store.lock, free || !store.lock) {
                store.lock = it
                LockService.check()
                draw()
            })
            head.addView(text(if (free) "열어 둘 앱" else "열어 둘 앱 (집중 중에는 바꿀 수 없어요)", 17f))
            val always = lock.always()
            val chosen = lock.chosen()
            apps = lock.launchable().filter { it.packageName != packageName }
                .map { App(it.packageName, it.loadLabel(packageManager).toString(), it.packageName in always) }
                .sortedWith(compareBy({ if (it.fixed) 0 else if (it.name in chosen) 1 else 2 }, { it.label.lowercase() }))
        }
        val at = list.onSaveInstanceState()
        list.adapter = null
        list.headerViewsCount.let { if (it > 0) list.removeHeaderView(header) }
        header = head
        list.addHeaderView(head, null, false)
        list.adapter = Apps(apps, free)
        list.onRestoreInstanceState(at)
    }

    private var header: View? = null

    private inner class Apps(val apps: List<App>, val free: Boolean) : BaseAdapter() {
        override fun getCount() = apps.size
        override fun getItem(i: Int) = apps[i]
        override fun getItemId(i: Int) = i.toLong()
        override fun getView(i: Int, old: View?, parent: ViewGroup): View {
            val app = apps[i]
            return toggle(app.label, app.fixed || app.name in lock.chosen(), free && !app.fixed, app.name) { lock.choose(app.name, it) }.apply {
                setPadding((20 * dp).toInt(), 0, (20 * dp).toInt(), 0)
            }
        }
    }

    private fun column() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding((20 * dp).toInt(), (12 * dp).toInt(), (20 * dp).toInt(), (4 * dp).toInt())
    }

    private fun text(value: String, size: Float) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(getColor(R.color.text))
        setPadding(0, (12 * dp).toInt(), 0, (8 * dp).toInt())
    }

    private fun button(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        setOnClickListener { action() }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT)
    }

    private fun toggle(label: String, on: Boolean, enabled: Boolean, icon: String? = null, change: (Boolean) -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        if (icon != null)
            addView(ImageView(context).apply {
                try {
                    setImageDrawable(packageManager.getApplicationIcon(icon))
                } catch (_: android.content.pm.PackageManager.NameNotFoundException) {
                }
            }, LinearLayout.LayoutParams((36 * dp).toInt(), (36 * dp).toInt()).apply { marginEnd = (14 * dp).toInt() })
        addView(
            Switch(context).apply {
                text = label
                textSize = 16f
                minHeight = (56 * dp).toInt()
                setTextColor(getColor(R.color.text))
                isChecked = on
                isEnabled = enabled
                setOnCheckedChangeListener { _, value -> change(value) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
    }
}
