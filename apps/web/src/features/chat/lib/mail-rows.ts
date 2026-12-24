import { NARROW_QUERY } from '@/lib/narrow-query';
import { rowSizes } from '@/lib/page-row';

/**
 * The mail list's rows in their order, as `MailInbox` shows them – for what steps through them
 * (j/k, the next mail once the open one goes). The list is virtualized: a row out of sight is not
 * in the page, so its order is read here and not from the DOM.
 */
export interface MailRow {
  /** The row's key (`data-mail-thread`): its mail, or its conversation. */
  key: string;
  conversation: string;
  message: string | undefined;
}

/**
 * One mail's height and the room under it, as the list lays them out (`MailRowsLayout`); `tall`: on
 * a phone and in a tablet's narrow list it takes two rows of the grid (`twoRowsClass`).
 */
export function mailRowSize(tall?: boolean) {
  const { rem, row, gap, line } = rowSizes();
  if (!tall) return { height: row, gap };
  return { height: window.matchMedia(NARROW_QUERY).matches ? rem * 4.25 : line + row, gap };
}

let state: {
  rows: readonly MailRow[];
  open?: string;
  closed?: string;
  list?: HTMLElement;
  /** Its rows are two high. */
  tall?: boolean;
} = {
  rows: [],
};

export function setMailRows(next: typeof state): void {
  state = next;
}

export function mailRows(): typeof state {
  return state;
}

/** The nearest box that scrolls around `element`, else the page. */
function scroller(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === 'auto' || overflowY === 'scroll') && at.scrollHeight > at.clientHeight)
      return at;
  }
  return null;
}

/**
 * A row brought into sight, as `scrollIntoView({ block: 'nearest' })` – also one out of sight,
 * not in the page yet: from its place in the list.
 */
export function revealMailRow(key: string): HTMLElement | null {
  const { rows, list, tall } = state;
  if (!list) return null;
  const row = list.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  if (row) {
    row.scrollIntoView({ block: 'nearest' });
    return row;
  }
  const at = rows.findIndex((each) => each.key === key);
  if (at < 0) return null;
  const { height, gap } = mailRowSize(tall);
  const top = list.getBoundingClientRect().top + at * (height + gap);
  const bottom = top + height;
  const box = scroller(list);
  const sight = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const by = top < sight.top ? top - sight.top : bottom > sight.bottom ? bottom - sight.bottom : 0;
  if (by) (box ?? window).scrollBy(0, by);
  return null;
}
