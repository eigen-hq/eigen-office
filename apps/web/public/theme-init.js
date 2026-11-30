// The theme before the first paint (mirrors `installTheme` in src/lib/theme.ts): the stored
// choice ("light" | "system" | "dark", JSON under `slider.theme`), the system's by default; the
// theme within it (`slider.theme.palettes`) and the background picture (`slider.backdrop`, its
// „Transparenz“ under `slider.backdrop.transparency`).
(function () {
  // `--color-canvas` per theme – mirrors `THEMES` in src/lib/palette.ts.
  var CANVAS = {
    dark: {
      standard: '#000000',
      mitternacht: '#0a0f1c',
      gruvbox: '#282828',
      'windows-98': '#004040',
      'mac-os-classic': '#2b2b2b',
      terminal: '#050a06',
      'dieter-rams': '#1f1e1c',
    },
    light: {
      standard: '#f4f4f5',
      sand: '#f3efe7',
      nord: '#e5e9f0',
      'windows-98': '#c0c0c0',
      'mac-os-classic': '#cccccc',
      terminal: '#f1f5ec',
      'dieter-rams': '#ecebe6',
    },
  };
  var read = function (key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      // No storage (private mode, blocked) or a broken value: the default stays.
      return null;
    }
  };
  var pref = 'system';
  var stored = read('slider.theme');
  if (stored === 'light' || stored === 'dark') pref = stored;
  var light =
    pref === 'light' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  var theme = light ? 'light' : 'dark';
  var root = document.documentElement;
  root.dataset.theme = theme;
  var palettes = read('slider.theme.palettes') || {};
  var palette = Object.prototype.hasOwnProperty.call(CANVAS[theme], palettes[theme])
    ? palettes[theme]
    : 'standard';
  if (palette !== 'standard') root.dataset.palette = palette;
  var backdrop = read('slider.backdrop');
  if (typeof backdrop === 'string' && backdrop.indexOf('data:image/') === 0) {
    var transparency = read('slider.backdrop.transparency');
    root.dataset.backdrop = '';
    root.style.setProperty('--backdrop-image', 'url("' + backdrop + '")');
    if (typeof transparency === 'number')
      root.style.setProperty(
        '--backdrop-opacity',
        String(Math.min(0.9, Math.max(0.1, transparency))),
      );
  }
  // The browser's chrome and the tablet apps' system bars take the canvas from the first paint.
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', CANVAS[theme][palette]);
})();
