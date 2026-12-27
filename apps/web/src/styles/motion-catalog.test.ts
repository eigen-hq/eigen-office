import { describe, expect, it } from 'vitest';

/**
 * Cloud moves and reacts to the pointer only as shadcn's components do (the user,
 * 2026-12-19: shadcn as it ships, nothing of ours on top) – no effects of our own outside
 * `components/ui/`, but for the few named below.
 */

/** Every source of Cloud and what it stands on (shell, components, hooks, lib). */
const SOURCES = import.meta.glob<string>(
  [
    '../features/{cloud,chat,calls,attachments,pages,workspaces,account}/**/*.{ts,tsx}',
    '../{shell,components,hooks,lib}/**/*.{ts,tsx}',
    '!**/*.test.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);

/** Moving outside the named utilities: Tailwind's own, an animation, motion written in script. */
const LOOSE_MOTION = [
  /(?<![\w-])(?:[\w-]+:)*transition(?:-(?!none\b)[\w[\]-]+)?(?![\w-])/,
  /(?<![\w-])(?:[\w-]+:)*duration-[\w[(]/,
  /(?<![\w-])(?:[\w-]+:)*ease-[\w[(]/,
  /(?<![\w-])(?:[\w-]+:)*delay-[\w[(]/,
  /(?<![\w-])(?:[\w-]+:)*animate-[\w[(]/,
  /\.animate\(/,
  /\btransition:\s*[`'"{]/,
  /\.style\.transition\b/,
  // The browser's own gliding: its own time, not the one set.
  /\bbehavior:\s*['"]smooth/,
];

/** Where motion or hover stands outside the catalog, and why. Nothing else may. */
const OWN_MOTION: Record<string, string> = {
  // The one place of the app's movements, each kind once (the user, 2026-12-21: „stell alle
  // Animationen auf shared Animations um“) – everything else takes them from there.
  'components/motion.tsx': 'the movements',
};
/** shadcn's parts (`components/ui/`), copied as they ship: their own hovers and transitions stay
 *  (the user, 2026-12-18: „alles raus“ meant our own effects, not the defaults shadcn or other
 *  components bring) – and are not switched off at the call site either. */
const OWN_MOTION_DIR = 'components/ui/';

/** Hover: the catalog's forms only. */
const HOVER = /(?<![\w-])((?:[\w-]+:)*(?:group-)?hover(?:\/[\w-]+)?:[^\s'"`]+)/g;
const HOVER_CATALOG: RegExp[] = [
  // „Aktionen zeigen“ (and the tooltip, the message's bar): what waits in a row shows on hover.
  /^(?:[\w-]+:)*group-hover(?:\/[\w-]+)?:(?:opacity-100|opacity-0|visible|flex|inline-flex|hidden)$/,
  // „Abdunkeln“: a link or picture that is itself the button.
  /^hover:opacity-80$/,
  // „Bildnachweis“.
  /^hover:text-foreground$/,
  // A mail's attachments ringed in their row's ground, under the pointer too (the user, 2026-12-20).
  /^group-hover:\[&_\[data-slot=avatar(?:-group-count)?\]\]:ring-muted$/,
];
/** The shared rows' own hovers, each once in its one place – the user's calls, 2026-12-19 to 22. */
const OWN_HOVER = new Set([
  'lib/field-ground.ts', // a field's ground, a step stronger under the pointer (2026-12-27)
  'lib/page-row.ts', // a list's row as the ghost button, its buttons a step past it
  'lib/selection-classes.ts', // the buttons on the open row's black ground
  'shell/SideBar.tsx', // the picked place keeps its ground
  'shell/SideBarHead.tsx', // the head shows no ground
]);

/** One form in one file, no other there – the user's calls of 2026-12-26. */
const OWN_HOVER_AT = new Set([
  'features/chat/components/mail/MailInbox.tsx group-hover:ring-muted', // the unread dot's ring in the row's ground
  'features/cloud/components/todos/TodoInbox.tsx hover:bg-muted', // the board's card, opaque as a list's row
  'features/cloud/components/todos/TodoTimeline.tsx hover:bg-transparent!', // the name on the open row's black
]);

/** The code without its comments – a comment may name what it does not do. */
const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('motion catalog', () => {
  it('Cloud moves and reacts to hover only in the named ways', () => {
    const loose: string[] = [];
    const hovers: string[] = [];
    expect(Object.keys(SOURCES).length).toBeGreaterThan(300);
    for (const [path, text] of Object.entries(SOURCES)) {
      const name = path.replace('../', '');
      code(text)
        .split('\n')
        .forEach((line, index) => {
          if (OWN_MOTION[name] || name.startsWith(OWN_MOTION_DIR)) return;
          for (const pattern of LOOSE_MOTION) {
            const hit = line.match(pattern);
            if (hit) loose.push(`${name}:${index + 1} ${hit[0]}`);
          }
          if (OWN_HOVER.has(name)) return;
          for (const [, token] of line.matchAll(HOVER))
            if (
              !HOVER_CATALOG.some((form) => form.test(token!)) &&
              !OWN_HOVER_AT.has(`${name} ${token}`)
            )
              hovers.push(`${name}:${index + 1} ${token}`);
        });
    }
    expect(loose, 'motion of our own').toEqual([]);
    expect(hovers, 'hover outside the catalog').toEqual([]);
  });
});
