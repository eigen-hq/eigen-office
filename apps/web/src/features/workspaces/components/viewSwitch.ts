import { useLayoutEffect } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/*
 * Switching between views whose labels are the page's title (`ViewTitles`, the mailboxes'
 * `MailboxTabs`): the labels morph into each other at once, the page crossfades
 * (`styles/index.css`), and what the other view shows comes in from top to bottom as it is there
 * (`watchEntering`) – read before, or only now on a first visit.
 */

/**
 * A click that never turns into a view transition (the page refused, an error): its
 * `data-transition` goes after this. One that does keeps it until its transition is finished
 * (`installViewSwitch`) – a fixed time was cut short when a page's code loads first.
 */
const SWITCH_FALLBACK_MS = 4000;
/** How long after a click what the other view puts on the page comes in – its first data too. */
const ENTER_WINDOW_MS = 2500;
/** One piece's way in. */
const ENTER_MS = 300;
/**
 * How much later a piece one screen's height further down starts: a front runs down the page,
 * what stands side by side (a row of a grid) comes together.
 */
const ENTER_SWEEP_MS = 360;
/** Taller than this, a piece comes as its parts – that many levels down at most. */
const ENTER_BIG_PX = 240;
const ENTER_DEPTH = 4;
/**
 * Never brought in: the chrome that stays (app header, side bar), what opens over the page, and
 * what morphs in the switch by a name of its own (the mailboxes' folders and rows).
 */
const STILL =
  '[data-app-header], [data-cloud-sidebar], dialog, [popover], [role="dialog"], [aria-live], .fixed, [data-mail-folders], [data-mail-list]';
/** A row of pieces in one: each of its entries comes in on its own. */
const LIST = 'ul, ol, tbody, [role="list"], [role="grid"], [role="listbox"]';

/** Set by a click on another view, taken by the view that shows next (`useViewSwitchTop`). */
let switching = false;
/** Clicks on other views so far: a transition only clears what no later click has set again. */
let switchClicks = 0;
/** Clears `data-transition` after a click that led nowhere (`SWITCH_FALLBACK_MS`). */
let transitionReset: ReturnType<typeof setTimeout> | undefined;
/** Watches for what the other view puts on the page (`watchEntering`), and its end. */
let entering: MutationObserver | undefined;
let enteringEnd: ReturnType<typeof setTimeout> | undefined;
/** The front running down the page (`bringIn`): when it stood where. */
let front: { at: number; top: number } | undefined;

/** Every view's label in the title, open or not: how it grows or shrinks in a switch (index.css). */
export const VIEW_TITLE_CLASS = '[view-transition-class:view-title]';

/** The other views' labels: smaller and lighter than the open one, ink on hover. */
export const VIEW_LINK_CLASS =
  'text-xl font-medium text-fg-subtle transition-colors duration-200 hover:text-fg';

/**
 * A click on another view's label (a `Link` with `viewTransition`): the labels morph and the
 * page crossfades (`styles/index.css`) instead of the import stage's transition. Also the
 * mailboxes' (`MailboxTabs`), with their own names.
 */
export function startViewSwitch() {
  switching = true;
  startFilterSwitch();
}

/**
 * A pick in a view's filter that changes what the page shows in place (Bibliothek: Vorlagen,
 * Schriften, Icons …): the same transition as a switch of views – the toolbar's parts morph to
 * their new widths, the picked segment slides to its place (`view-part-pick`), what the page
 * shows now comes in – but the page keeps its scroll offset. Its navigation needs
 * `viewTransition`.
 */
export function startFilterSwitch() {
  switchClicks += 1;
  // Picks the light switch transition instead of the import stage's (index.css).
  const root = document.documentElement;
  root.dataset.transition = 'workspace-view';
  // An earlier click's timer would clear it in the middle of this switch: the page
  // then fell back to the import stage's blur and the header to the crossfade.
  clearTimeout(transitionReset);
  transitionReset = setTimeout(() => delete root.dataset.transition, SWITCH_FALLBACK_MS);
  watchEntering();
}

/**
 * A switch's view transition (React Router starts it) keeps `data-transition` until it is
 * finished – unless a later click set it anew for its own.
 */
export function installViewSwitch() {
  if (typeof document.startViewTransition !== 'function') return;
  const start = document.startViewTransition.bind(document);
  const root = document.documentElement;
  document.startViewTransition = ((update?: ViewTransitionUpdateCallback) => {
    const transition = start(update);
    if (root.dataset.transition !== 'workspace-view') return transition;
    clearTimeout(transitionReset);
    const clicks = switchClicks;
    void transition.finished.finally(() => {
      if (switchClicks === clicks && root.dataset.transition === 'workspace-view') {
        delete root.dataset.transition;
      }
    });
    return transition;
  }) as typeof document.startViewTransition;
}

/**
 * The title morphs at once; the page below doesn't wait for its data. Whatever the other view
 * puts on the page in the next moments – at once from the cache, or when its first data comes,
 * and again for what that data loads in turn – rises and fades in piece by piece: a page's
 * sections, a list's rows, a group of buttons. Not the title's own block (it morphs), nor the
 * chrome that stays (`STILL`).
 */
function watchEntering() {
  entering?.disconnect();
  clearTimeout(enteringEnd);
  front = undefined;
  if (prefersReducedMotion() || typeof MutationObserver === 'undefined') return;
  const observer = new MutationObserver((records) => {
    const added: Element[] = [];
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.isConnected) added.push(node);
      }
    }
    // Only the outermost of what came: the rest come with it.
    const roots = added.filter(
      (node) => !added.some((other) => other !== node && other.contains(node)),
    );
    const title = document.querySelector('h1');
    const keep = title?.closest('header > *') ?? title;
    const pieces: HTMLElement[] = [];
    for (const root of roots) collectPieces(root, keep, pieces);
    bringIn(pieces);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  entering = observer;
  enteringEnd = setTimeout(() => observer.disconnect(), ENTER_WINDOW_MS);
}

/**
 * The pieces in what came (`splitPiece`). Around the title's block (or what stays) only its
 * other parts.
 */
function collectPieces(node: Element, keep: Element | null, pieces: HTMLElement[]) {
  if (node.closest(STILL) || keep?.contains(node)) return;
  if (node.contains(keep) || node.querySelector(STILL)) {
    for (const child of node.children) collectPieces(child, keep, pieces);
    return;
  }
  splitPiece(node, ENTER_DEPTH, pieces);
}

/**
 * A piece, or – through wrappers of one – the row of several in it, when it is a list or too
 * big to come as one (a page's text: its sections; a panel: its groups).
 */
function splitPiece(node: Element, depth: number, pieces: HTMLElement[]) {
  let row: Element = node;
  while (row.children.length === 1) row = row.children[0]!;
  const big = node.getBoundingClientRect().height > ENTER_BIG_PX;
  if (depth > 0 && row.children.length > 1 && (big || row.matches(LIST))) {
    for (const child of row.children) splitPiece(child, depth - 1, pieces);
  } else if (node instanceof HTMLElement) {
    pieces.push(node);
  }
}

/**
 * Each piece on screen rises and fades in as the front reaches it – by where it stands, not by
 * when it came: what the page adds a moment later (the next page of a grid) joins the same front
 * at its place. What comes only after the front has passed it (the first data, after its
 * skeleton) starts a new front at its top.
 */
function bringIn(pieces: readonly HTMLElement[]) {
  const height = window.innerHeight;
  const shown = pieces
    .map((piece) => ({ piece, box: piece.getBoundingClientRect() }))
    .filter(({ box }) => box.height > 0 && box.width > 0 && box.top <= height);
  if (shown.length === 0) return;
  // The timeline's time: the same for all that comes in one frame.
  const now = Number(document.timeline.currentTime ?? performance.now());
  const top = Math.min(...shown.map(({ box }) => box.top));
  if (!front || top < front.top + ((now - front.at) / ENTER_SWEEP_MS) * height) {
    front = { at: now, top };
  }
  const easing =
    getComputedStyle(document.documentElement).getPropertyValue('--ease-emphasized').trim() ||
    'ease-out';
  for (const { piece, box } of shown) {
    const animation = piece.animate(
      [
        { opacity: 0, translate: '0 8px' },
        { opacity: 1, translate: '0 0' },
      ],
      {
        duration: ENTER_MS,
        delay: ((box.top - front.top) / height) * ENTER_SWEEP_MS,
        easing,
        fill: 'backwards',
      },
    );
    // All of a front from its one start: a row split over two frames still comes as one.
    animation.startTime = front.at;
  }
}

/**
 * Clicks while a view transition still runs – a switch of views or mailboxes, a folder's files
 * flying in: what moves is pictures over the page, and the real things under them take no click
 * (the browser's rule) – so the click lands on the page's root. It ends the transition at once
 * and goes on to what stands there now: the next view, mailbox or folder opens without waiting.
 */
export function installClickThrough() {
  document.addEventListener('click', clickThrough);
}

function clickThrough(event: MouseEvent) {
  if (event.target !== document.documentElement) return;
  const transition = (document as Document & { activeViewTransition?: ViewTransition | null })
    .activeViewTransition;
  if (!transition) return;
  const { clientX: x, clientY: y } = event;
  transition.skipTransition();
  void transition.finished.finally(() =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('a[href], button')?.click(),
  );
}

/**
 * The other view starts at the top. Without this it kept the scroll offset (a trackpad nudge
 * of 1px is enough): on a view too short to scroll, Safari only clamps it to 0 a moment after
 * the switch, and the whole page dropped by that much. Before paint – and inside the view
 * transition's update, so its new snapshot already shows the page at the top. `current`: the
 * open view – a page that stays mounted (the mailboxes) switches without mounting anew.
 */
export function useViewSwitchTop(current: string) {
  useLayoutEffect(() => {
    if (!switching) return;
    switching = false;
    window.scrollTo(0, 0);
  }, [current]);
}
