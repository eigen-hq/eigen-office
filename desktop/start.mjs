// The app's entry: Slider – or, started by its local service with `--eigen-render-helper`, the
// service's server Chrome (render-helper.mjs; apps/api/src/render/electron.ts).
if (process.argv.includes('--eigen-render-helper')) await import('./render-helper.mjs');
else await import('./main.mjs');
