package app.studyplanner

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** Shows the planner site and links it to the phone's notifications. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var offline: View
    private val site: Uri = Uri.parse(BuildConfig.SITE)

    /** The page waiting to hear about this phone. */
    private var page: JavaScriptReplyProxy? = null
    private var allowed = false
    private var locks = false

    @SuppressLint("SetJavaScriptEnabled", "RequiresFeature")
    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        allowed = Alarms.allowed(this)
        locks = locks()
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        web = WebView(this).apply {
            setBackgroundColor(getColor(R.color.background))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webChromeClient = WebChromeClient()
            webViewClient = Client()
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
            WebViewCompat.addWebMessageListener(web, "PlannerApp", setOf(BuildConfig.SITE)) { _, message, _, main, reply ->
                if (main) message.data?.let { receive(JSONObject(it).optString("type"), reply) }
            }

        offline = offlineView()
        val root = FrameLayout(this)
        root.addView(web)
        root.addView(offline)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 33)
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::back)

        if (saved == null || web.restoreState(saved) == null) web.loadUrl(address(intent) ?: "${BuildConfig.SITE}/")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        address(intent)?.let(web::loadUrl)
    }

    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        web.saveState(out)
    }

    override fun onResume() {
        super.onResume()
        // Back from the phone's settings, perhaps with notifications turned on.
        val now = Alarms.allowed(this)
        if (now != allowed || locks() != locks) {
            allowed = now
            locks = locks()
            introduce()
            if (now) Alarms(this).refresh()
        }
    }

    private fun locks() = Store(this).lock && Lock(this).permitted()

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    /** Where a notification, or the browser after signing in, leads. */
    private fun address(intent: Intent): String? {
        intent.getStringExtra(QUERY)?.let { return "${BuildConfig.SITE}/$it" }
        val data = intent.data ?: return null
        if (data.scheme != "studyplanner" || data.host != "return") return null
        val search = Uri.parse("?" + (data.getQueryParameter("search") ?: ""))
        // A new address each time, or the page would not load again.
        val to = Uri.parse("${BuildConfig.SITE}/").buildUpon().appendQueryParameter("return", System.currentTimeMillis().toString())
        for (name in listOf("google", "error", "error_code")) search.getQueryParameter(name)?.let { to.appendQueryParameter(name, it) }
        return "${to.build()}#${data.getQueryParameter("hash") ?: ""}"
    }

    private fun receive(type: String, reply: JavaScriptReplyProxy) {
        when (type) {
            "hello" -> {
                page = reply
                if (!allowed && Build.VERSION.SDK_INT >= 33 && !Store(this).registered)
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
                else introduce()
            }
            "ready" -> {
                Store(this).registered = true
                SyncJob.regularly(this)
                Sync.later(this)
            }
            "sync" -> Sync.later(this)
            "bye" -> {
                Alarms(this).clear()
                SyncJob.stop(this)
            }
            "lock" -> startActivity(Intent(this, LockSettingsActivity::class.java))
            "settings" -> startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName),
            )
        }
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
        allowed = Alarms.allowed(this)
        introduce()
    }

    private fun introduce() {
        val to = page ?: return
        val secret = Store(this).secret
        Sync.pushToken(this) { token ->
            val hello = JSONObject().put("secret", secret).put("token", token ?: JSONObject.NULL)
                .put("notifications", allowed).put("lock", locks)
            @SuppressLint("RequiresFeature")
            if (to === page && !isDestroyed) to.postMessage(hello.toString())
        }
    }

    @SuppressLint("GestureBackNavigation")
    @Deprecated("Android 12 and older")
    override fun onBackPressed() = back()

    /** Closes an open dialog, then goes back, then leaves. */
    private fun back() = web.evaluateJavascript(
        "(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); d?.close(); return !!d; })()",
    ) { closed ->
        when {
            closed == "true" -> Unit
            web.canGoBack() && offline.visibility != View.VISIBLE -> web.goBack()
            else -> moveTaskToBack(true)
        }
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val to = request.url
            val own = to.scheme == site.scheme && to.authority == site.authority
            // Google refuses to sign people in inside an app, and must see its cookies set in the browser.
            if (own && to.path?.startsWith("/api/") != true) return false
            if (to.scheme == "https" || to.scheme == "http")
                try {
                    CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, to)
                } catch (_: ActivityNotFoundException) {
                }
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) return
            view.visibility = View.INVISIBLE
            offline.visibility = View.VISIBLE
        }
    }

    /** Only for a first start without a connection; after that the page opens by itself. */
    private fun offlineView() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        visibility = View.GONE
        setBackgroundColor(getColor(R.color.background))
        addView(TextView(context).apply {
            text = "연결할 수 없어요"
            textSize = 17f
            gravity = Gravity.CENTER
            setTextColor(getColor(R.color.text))
        })
        addView(
            Button(context).apply {
                text = "다시 시도"
                setOnClickListener {
                    offline.visibility = View.GONE
                    web.visibility = View.VISIBLE
                    web.reload()
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = 48 },
        )
    }

    companion object {
        const val QUERY = "query"
    }
}
