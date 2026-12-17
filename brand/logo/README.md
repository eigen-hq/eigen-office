# Eigen Office logo

Eigen's mark – three blocks: a long bar on top, a block under it, a corner piece below right
(`LogoMark` in `apps/web/src/ui/Logo.tsx`, a 32 × 32 box) – and the word „Eigen Office“, as SVG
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
piece as glass, exported by Apple's Icon Composer from `icon/Eigen.icon/` – as are Cloud's and
Sender's (`scripts/app-icons.ts`). From it come the desktop app's icon (`desktop/icon.png`) and the
site's root icons in `apps/web/public` (`icon-192/512.png`, `apple-touch-icon.png`,
`icon-maskable-512.png`). The browser-tab favicon (`favicon.svg`) is the flat mark in the text's
colour; `favicon.ico` the black tile at 16, 32 and 48 px.

The files come from `bun scripts/logo-files.ts` (SVG), `bun scripts/logo-png.ts` (PNG and
`favicon.ico`) and `bun scripts/app-icons.ts Eigen` (the app icon; needs Xcode). The mails' mark is
`apps/api/src/mail/logo.ts`.

The name and logo of Eigen are not licensed under the AGPL: all rights reserved.
