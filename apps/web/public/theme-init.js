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
})();
