// The theme before the first paint (mirrors `installTheme` in src/lib/theme.ts): the stored
// choice ("light" | "system" | "dark", JSON under `slider.theme`), the system's by default.
(function () {
  // shadcn's `--background` of each – mirrors `CANVAS` in src/lib/theme.ts.
  var CANVAS = { dark: '#0a0a0a', light: '#ffffff' };
  var pref = 'system';
  try {
    var stored = JSON.parse(localStorage.getItem('slider.theme') || 'null');
    if (stored === 'light' || stored === 'dark') pref = stored;
    // Themes within light and dark and the background picture are gone (2026-12-17): what an
    // older version kept for them goes too – the picture was a data URL of its own.
    [
      'slider.theme.palettes',
      'slider.backdrop',
      'slider.backdrop.transparency',
      'slider.backdrop.credit',
    ].forEach(function (key) {
      localStorage.removeItem(key);
    });
  } catch {
    // No storage (private mode, blocked) or a broken value: the default stays.
  }
  var light =
    pref === 'light' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  var theme = light ? 'light' : 'dark';
  // shadcn's way: `.dark` on <html>.
  document.documentElement.classList.toggle('dark', !light);
  // The browser's chrome and the tablet apps' system bars take the canvas from the first paint.
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', CANVAS[theme]);
  // An iPad's installed app starts under its status bar, not behind it: there iPadOS blurs what
  // lies near the bar, deep into the page's head. The bar's ground comes from `.ipad-bar-ground`
  // (index.css). iOS takes this over as the app is put on the home screen. (An iPad says it is a
  // Mac; a Mac has no touch screen, an iPhone asked for the desktop site a small one: lib/install.ts.)
  var agent = navigator.userAgent;
  var tablet = Math.min(window.screen.width, window.screen.height) >= 500;
  if (tablet && (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1))) {
    document.documentElement.setAttribute('data-ipad', '');
    var bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (bar) bar.setAttribute('content', 'default');
  }
  // The tab's icon: the bare mark, white on a dark tab bar, black on a light one. By the system
  // (the tab bar follows it), not by the theme chosen here. Files of their own, as Safari ignores
  // the colour scheme inside favicon.svg and puts a white tile behind the black mark. In the
  // background the mark wakes up as a face: one bar still lies, the other stands up as an eye, its
  // corner tips into a grin. Not before the page has loaded: Safari keeps the icon it finds then,
  // whatever comes later (a changed scheme: src/lib/app-version.ts).
  var icon = document.querySelector('link[rel="icon"]');
  var darkBar = window.matchMedia('(prefers-color-scheme: dark)');
  var face = false;
  // Its own address each load: reloaded, Safari keeps the old icon if it knows the new one's address.
  var fresh = '.svg?' + Date.now();
  function setIcon() {
    var color = darkBar.matches ? 'white' : 'black';
    icon.setAttribute('href', '/favicon-' + (face ? 'face-' : '') + color + fresh);
  }
  if (icon) {
    setIcon();
    darkBar.addEventListener('change', setIcon);
    document.addEventListener('visibilitychange', function () {
      face = document.hidden && document.readyState === 'complete';
      setIcon();
    });
  }
})();
