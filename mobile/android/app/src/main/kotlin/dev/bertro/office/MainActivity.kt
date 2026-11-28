package dev.bertro.office

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.browser.customtabs.CustomTabsIntent
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// Eigen Office on an Android tablet: the server's pages (`OfficeWebView`), signed in as the desktop
// apps are (`Session`), with handwriting read on the device (`InkReading`).

/** `--color-canvas` of the web app's light theme (`apps/web/src/styles/index.css`). */
private val CANVAS_LIGHT = Color.rgb(0xf4, 0xf4, 0xf5)

class MainActivity : Activity() {
  private val scope = MainScope()
  private lateinit var session: Session
  private lateinit var root: FrameLayout
  private var web: OfficeWebView? = null
  private var message: TextView? = null
  private var busy = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    session = Session(this)
    root = FrameLayout(this)
    // Edge to edge: the bars' room as padding, the keyboard's too.
    root.setOnApplyWindowInsetsListener { view, insets ->
      val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      val keyboard = insets.getInsets(WindowInsets.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
      WindowInsets.CONSUMED
    }
    setContentView(root)
    // From Android 15 every app is edge to edge; below, it asks for that – the same look on 11–14.
    if (Build.VERSION.SDK_INT < 35) {
      window.setDecorFitsSystemWindows(false)
      @Suppress("DEPRECATION")
      window.statusBarColor = Color.TRANSPARENT
      @Suppress("DEPRECATION")
      window.navigationBarColor = Color.TRANSPARENT
      window.attributes = window.attributes.apply {
        layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
      }
    }
    // The bars' room is the page's (`paint`): no scrim of the system's over it.
    window.isNavigationBarContrastEnforced = false
    window.isStatusBarContrastEnforced = false
    if (Build.VERSION.SDK_INT >= 33) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
    }
    show()
    take(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    take(intent)
  }

  /** `slider-tablet://auth?code&state` – from the browser. */
  private fun take(intent: Intent?) {
    val link = intent?.data ?: return
    scope.launch {
      try {
        if (session.take(link) != null) show()
      } catch (error: Exception) {
        say(error.message ?: "Die Anmeldung hat nicht geklappt.")
      }
    }
  }

  private fun show() {
    web?.view?.destroy()
    web = null
    message = null
    changing = null
    serverField = null
    root.removeAllViews()
    val account = session.signedIn
    // Until the page says its colour: the canvas of the system's light or dark.
    paint(if (night()) Color.BLACK else CANVAS_LIGHT)
    if (account != null) {
      val shown = OfficeWebView(this, scope, account, { scope.launch { session.signOut(); show() } }) { paint(it) }
      shown.view.setBackgroundColor(Color.TRANSPARENT)
      web = shown
      root.addView(shown.view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
      shown.start()
      // The model from Google now, not at the first drawing read (only once per language).
      scope.launch { runCatching { InkReader.fetch(listOf("de")) } }
    } else {
      root.addView(startView())
      if (BuildConfig.DEBUG) Probe.started(this)
    }
  }

  /** The start screen anew (light or dark, size changed) – what is typed and said stays. */
  private fun redrawStart() {
    val open = choosing
    val typed = serverField?.text?.toString()
    val said = message?.text
    root.removeAllViews()
    paint(if (night()) Color.BLACK else CANVAS_LIGHT)
    root.addView(startView())
    if (open) {
      changeServer(true)
      if (typed != null) serverField?.apply { setText(typed); setSelection(typed.length) }
    }
    message?.text = said
  }

  /** The start screen's „Server ändern“: open (its field) or closed (the server shown small). */
  private var changing: ((Boolean) -> Unit)? = null
  private var choosing = false
  private var serverField: EditText? = null

  fun changeServer(open: Boolean) {
    changing?.invoke(open)
  }

  /**
   * Before signing in – as the iPad app's start (`OfficeApp.swift`) and the desktop apps'
   * (`desktop/cloud/start.html`): the web login's dot grid, „Anmelden“ at the server shown small
   * under it (the one signed in to last, else `HOSTED_SERVER`), „Server ändern“ opens its field
   * and „Abbrechen“ (or back) goes back.
   */
  private fun startView(): View {
    val dp = { value: Int ->
      TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()
    }
    // The web app's tokens (`apps/web/src/styles/index.css`), dark and light.
    val dark = night()
    val ink = { dim: Float, light: Float ->
      if (dark) Color.argb((dim * 255).toInt(), 255, 255, 255) else Color.argb((light * 255).toInt(), 0, 0, 0)
    }
    val canvas = if (dark) Color.BLACK else CANVAS_LIGHT
    val fg = ink(0.9f, 0.88f)
    val subtle = ink(0.5f, 0.46f)
    val weight = { w: Int -> Typeface.create(Typeface.DEFAULT, w, false) }
    val label = { value: String, size: Float, color: Int, w: Int ->
      TextView(this).apply {
        text = value
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        setTextColor(color)
        typeface = weight(w)
      }
    }
    val rounded = { fill: Int, stroke: Int? ->
      GradientDrawable().apply {
        cornerRadius = dp(12).toFloat()
        setColor(fill)
        if (stroke != null) setStroke(dp(1), stroke)
      }
    }
    // Narrow (a phone, a split screen): the column takes what is there, the title row shrinks.
    val room = dp(resources.configuration.screenWidthDp) - dp(48)
    val wide = minOf(dp(380), room)
    val narrow = minOf(dp(320), room)
    val scale = minOf(1f, room / dp(340).toFloat())
    val wrap = { width: Int, top: Int ->
      LinearLayout.LayoutParams(width, WRAP_CONTENT).apply { topMargin = dp(top) }
    }

    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
    }
    val logo = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      addView(
        ImageView(context).apply { setImageResource(R.drawable.cloud_mark) },
        LinearLayout.LayoutParams((dp(62) * scale).toInt(), (dp(55) * scale).toInt()),
      )
      addView(
        label("Eigen Office", 44f * scale, fg, 600).apply {
          letterSpacing = -0.02f
          maxLines = 1
        },
        LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = (dp(14) * scale).toInt() },
      )
    }
    column.addView(logo, wrap(WRAP_CONTENT, 0))
    column.addView(
      label("Deine Präsentationen, Dateien und Seiten als App.\nMelde dich bei deinem Konto an.", 14f, subtle, 400).apply {
        gravity = Gravity.CENTER
        setLineSpacing(dp(3).toFloat(), 1f)
      },
      wrap(wide, 24),
    )

    val form = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    val field =
      EditText(this).also { serverField = it }.apply {
        setText(session.lastServer)
        hint = "office.firma.de"
        setHintTextColor(subtle)
        setTextColor(fg)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        background = rounded(ink(0.06f, 0.04f), ink(0.12f, 0.12f))
        setPadding(dp(12), 0, dp(12), 0)
        isSingleLine = true
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        imeOptions = EditorInfo.IME_ACTION_GO
      }
    val fieldBox = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      visibility = View.GONE
      addView(label("Adresse des Eigen-Office-Servers", 12f, subtle, 500))
      addView(field, LinearLayout.LayoutParams(MATCH_PARENT, dp(40)).apply { topMargin = dp(6) })
    }
    form.addView(fieldBox, wrap(MATCH_PARENT, 0))
    // The web login's primary button: 44 high, 12 round.
    val button = Button(this).apply {
      text = "Anmelden"
      isAllCaps = false
      stateListAnimator = null
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      typeface = weight(500)
      setTextColor(if (dark) Color.BLACK else Color.WHITE)
      val pressed = if (dark) Color.argb(40, 0, 0, 0) else Color.argb(60, 255, 255, 255)
      background = RippleDrawable(ColorStateList.valueOf(pressed), rounded(ink(0.9f, 0.88f), null), null)
      elevation = dp(if (dark) 0 else 2).toFloat()
    }
    form.addView(button, LinearLayout.LayoutParams(MATCH_PARENT, dp(44)).apply { topMargin = dp(12) })
    val host = label(shown(session.lastServer), 13f, subtle, 400)
    val bar = label("|", 13f, subtle, 400).apply { importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }
    val link = { value: String -> label(value, 13f, ink(0.7f, 0.62f), 500).apply { isClickable = true; isFocusable = true } }
    val change = link("Server ändern")
    val back = link("Abbrechen").apply { visibility = View.GONE }
    val line = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      val gap = { LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(6) } }
      addView(host)
      addView(bar, gap())
      addView(change, gap())
      addView(back)
    }
    form.addView(line, wrap(MATCH_PARENT, 12))
    column.addView(form, wrap(narrow, 24))
    val said = label("", 14f, fg, 400).apply { gravity = Gravity.CENTER }
    column.addView(said, wrap(narrow, 24))
    message = said

    val keyboard = getSystemService(InputMethodManager::class.java)
    changing = { open ->
      choosing = open
      fieldBox.visibility = if (open) View.VISIBLE else View.GONE
      for (shownSmall in listOf(host, bar, change)) shownSmall.visibility = if (open) View.GONE else View.VISIBLE
      back.visibility = if (open) View.VISIBLE else View.GONE
      said.text = ""
      if (open) {
        field.requestFocus()
        field.selectAll()
        keyboard.showSoftInput(field, 0)
      } else {
        field.setText(session.lastServer)
        keyboard.hideSoftInputFromWindow(field.windowToken, 0)
      }
    }
    choosing = false
    change.setOnClickListener { changeServer(true) }
    back.setOnClickListener { changeServer(false) }
    // „Anmelden“ goes to the server shown: the one small, or the one typed.
    val go = { signIn(if (choosing) field.text.toString() else session.lastServer) }
    button.setOnClickListener { go() }
    field.setOnEditorActionListener { _, action, _ -> (action == EditorInfo.IME_ACTION_GO).also { if (it) go() } }
    // Under the system bars too: the root's padding is theirs.
    root.background = LayerDrawable(arrayOf(ColorDrawable(canvas), dotGrid(dp(22), dp(1), ink(0.14f, 0.12f))))
    // Short (a phone on its side, the keyboard up): it scrolls rather than cut off the form.
    return ScrollView(this).apply {
      isFillViewport = true
      addView(
        FrameLayout(context).apply {
          // A little above the middle, as the web app's login.
          setPadding(dp(24), dp(24), dp(24), dp(24) + dp(96))
          addView(column, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.CENTER))
        },
      )
    }
  }

  private fun night() =
    (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  /**
   * The system bars' room (the root's padding) in the page's colour, their icons dark on a light
   * one – the page goes on under them, as in a browser's own app.
   */
  private fun paint(color: Int) {
    root.background = ColorDrawable(color)
    val light = Color.luminance(color) > 0.5f
    val both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
    window.insetsController?.setSystemBarsAppearance(if (light) both else 0, both)
  }

  /** The web app's `dot-grid`: a dot in the middle of every `cell`, tiled. */
  private fun dotGrid(cell: Int, radius: Int, color: Int): BitmapDrawable {
    val tile = Bitmap.createBitmap(cell, cell, Bitmap.Config.ARGB_8888)
    Canvas(tile).drawCircle(cell / 2f, cell / 2f, radius.toFloat(), Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color })
    return BitmapDrawable(resources, tile).apply { setTileModeXY(Shader.TileMode.REPEAT, Shader.TileMode.REPEAT) }
  }

  /** The server as it is shown small: its host, the whole origin when it is not https. */
  private fun shown(server: String): String {
    val url = Uri.parse(server)
    return if (url.scheme == "https") url.authority ?: server else server
  }

  fun signIn(server: String) {
    if (busy) return
    busy = true
    say("")
    scope.launch {
      try {
        val link = session.begin(server)
        say("Weiter im Browser. Bestätige dort die Anmeldung.")
        if (BuildConfig.DEBUG && Probe.noBrowser(this@MainActivity)) Probe.signInLink(link)
        else CustomTabsIntent.Builder().build().launchUrl(this@MainActivity, link)
      } catch (error: Exception) {
        say(error.message ?: "Die Anmeldung hat nicht geklappt.")
      } finally {
        busy = false
      }
    }
  }

  private fun say(text: String) {
    message?.text = text
  }

  private fun back() {
    if (web == null && choosing) return changeServer(false)
    val view = web?.view
    if (view != null && view.canGoBack()) view.goBack() else finish()
  }

  // `uiMode` and the size are the activity's own (manifest): the start screen follows them anew.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    if (web == null) redrawStart()
  }

  @Deprecated("Below Android 13 only; above, OnBackInvokedDispatcher.")
  @SuppressLint("GestureBackNavigation")
  override fun onBackPressed() {
    back()
  }

  @Deprecated("The web view's file picker.")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    web?.onActivityResult(requestCode, resultCode, data)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, results)
    web?.onPermissionsResult(requestCode, results)
  }

  override fun onDestroy() {
    web?.view?.destroy()
    scope.cancel()
    super.onDestroy()
  }
}
