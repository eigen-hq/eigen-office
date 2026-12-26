# Eigen Office logo

Eigen's mark – three blocks: a long bar on top, a block under it, a corner piece below right
(`LogoMark` in `apps/web/src/components/logo.tsx`, a 32 × 32 box) – and the word „Eigen Office“, as SVG
(the word as outlines, no font needed) and as PNG with a transparent background, one folder per
layout:

| Folder        | Layout                       | PNG width |
| ------------- | ---------------------------- | --------- |
| `horizontal/` | mark beside the word         | 4000 px   |
| `stacked/`    | mark above the word, centred | 2048 px   |
| `mark/`       | mark alone                   | 2048 px   |
| `word/`       | word alone                   | 4000 px   |
| `icon/`       | tiles and app icons          | 1024 px   |

Each layout comes for light backgrounds (`eigen-light`, `#141414`) and dark ones (`eigen-dark`,
white at 90 %). The word mark is the app's four times over: an 88 px mark, 24 gap, the word in Inter
Semi Bold at 72 px, tracking −2.5 %, the mark centred on the capitals. Above the word the mark is
1.6 × larger, 48 above the capitals. In `icon/`, `eigen-white` / `eigen-black` show the mark on a
white or black square tile, 58 % of its width.

`icon/eigen-app-icon.png` is the app icon: the mark on a dark tile (`#2b2b2b` to black), the corner
piece as glass, exported by Apple's Icon Composer from `icon/Eigen.icon/` (`scripts/app-icons.ts`).
Cloud has no mark or icon of its own: it wears Eigen's mark beside its name, and
their desktop apps the same icon. From it come the desktop apps' icons (`desktop/icon.png`,
`desktop/cloud/icon.png`) and the web app's icons in `apps/web/public`
(`icon-192/512.png`, `icon-maskable-512.png`); `apple-touch-icon.png` is the mark flat and all white on
a nearly black tile (`#1c1c1c` to black), because iOS makes its own glass of it. The browser-tab favicon
(`favicon.svg`) is the flat mark in the text's colour, `favicon-white.svg`/`favicon-black.svg` the
same in one colour each (`theme-init.js` picks one, for Safari), `favicon-face-white/black.svg` the mark
as a face for a tab in the background; `favicon.ico` the black tile at 16, 32 and
48 px.

`icon/Cloud.icon/` is left from Cloud's former icon only because the iPad app (`mobile/ios/project.yml`)
still names it; the Android app's adaptive icon (`mobile/android/…/drawable`) is drawn from it too.

The files come from `bun scripts/logo-files.ts` (SVG), `bun scripts/logo-png.ts` (PNG and
`favicon.ico`) and `bun scripts/app-icons.ts Eigen` (the app icon; needs Xcode). The mails' mark is
`apps/api/src/mail/logo.ts`.

The name and logo of Eigen are not licensed under the AGPL: all rights reserved.
