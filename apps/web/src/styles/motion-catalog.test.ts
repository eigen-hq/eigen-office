import { describe, expect, it } from 'vitest';

/**
 * Cloud and Sender move and react to the pointer only in the catalog's named ways (the user,
 * 2026-12-16: „dass wir nicht mehr da landen“ – dozens of loose effects nobody had an overview
 * of). The catalog: design-system.md §7, the Office page „Animationen und Hover“, the
 * `motion-*` utilities in `index.css`. A new effect goes there first, then into code.
 */

/** Every source of Cloud and Sender and what they stand on (shell, ui, components, hooks, lib). */
const SOURCES = import.meta.glob<string>(
  [
    '../features/{cloud,sender,calls,attachments,commands,pages,workspaces,account}/**/*.{ts,tsx}',
    '../{shell,ui,components,hooks,lib}/**/*.{ts,tsx}',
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
];

/** Where motion or hover stands outside the catalog, and why. Nothing else may. */
const OWN_MOTION: Record<string, string> = {
  // „Panel kommt“: the panel that went slides out as a still copy (`slideOut`).
  'ui/SidePanel.tsx': 'Panel kommt',
  // „Seite weicht“: a toolbar part's width eased in script as long as its column moves.
  'lib/useWidthMorph.ts': 'Seite weicht',
  // The motion tokens' script side (`motionMs`).
  'lib/motion.ts': 'tokens',
  // Follows the pointer (outside the rule, design-system.md §7).
  'hooks/use-drag-sort.ts': 'pointer',
  // Its view transition ended on a click (a `transition` object, no motion of its own).
  'features/workspaces/components/viewSwitch.ts': 'view transition',
  // Came over from Slider's viewer with the chat, the recorder, the photos and the reactions
  // Cloud and Sender use (2026-12-17): their own motion, not yet brought into the catalog.
  'features/attachments/media/VoiceMemoBar.tsx': 'from Slider',
  'features/attachments/media/Waveform.tsx': 'from Slider',
  'features/cloud/components/chat/ChatPanel.tsx': 'from Slider',
  'features/cloud/components/photos/PhotoGrid.tsx': 'from Slider',
  'features/sender/components/reactions/ReactionGlyph.tsx': 'from Slider',
  'features/sender/components/reactions/Reactions.tsx': 'from Slider',
  // shadcn's look as it ships (its transitions and hovers) until we settle our own (the user,
  // 2026-12-17) – its parts and the kit's parts dressed in them.
  'ui/SegmentedControl.tsx': 'shadcn',
  'ui/TextField.tsx': 'shadcn',
  'ui/Toggle.tsx': 'shadcn',
  'ui/Popover.tsx': 'shadcn',
  'ui/MenuItem.tsx': 'shadcn',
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
  /^hover:text-fg$/,
];

/** The code without its comments – a comment may name what it does not do. */
const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('motion catalog', () => {
  it('Cloud and Sender move and react to hover only in the named ways', () => {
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
          for (const [, token] of line.matchAll(HOVER))
            if (!HOVER_CATALOG.some((form) => form.test(token!)))
              hovers.push(`${name}:${index + 1} ${token}`);
        });
    }
    expect(loose, 'motion outside motion-panel/-give/-morph/-fold').toEqual([]);
    expect(hovers, 'hover outside the catalog').toEqual([]);
  });
});
