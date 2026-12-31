import { rowSizes } from '@/lib/page-row';
import { overflowingBoxOf } from '@/lib/press';

/**
 * The mail list's rows in their order, as `MailInbox` shows them – for what steps through them
 * (j/k, the next mail once the open one goes). The list is virtualized: a row out of sight is not
 * in the page, so its order is read here and not from the DOM.
 */
interface MailRow {
  /** The row's key (`data-mail-thread`): its mail, or its conversation. */
  key: string;
  conversation: string;
  message: string | undefined;
  /** Among those that stay over the others (`PinnedMails`). */
  pinned: boolean;
}

/** So many pinned mails stay in sight as the others scroll; more are scrolled to among them. */
export const PINNED_IN_SIGHT = 3;

/**
 * One mail's height and the room under it, as the list lays them out (`MailRowsLayout`); `tall`: on
 * a phone and in a tablet's narrow list it takes two rows of the grid (`twoRowsClass`).
 */
export function mailRowSize(tall?: boolean) {
  const { row, gap, line } = rowSizes();
  return { height: tall ? line + row : row, gap };
}

let state: {
  rows: readonly MailRow[];
  open?: string;
  closed?: string;
  /** What holds both lists, the pinned ones' and the others'. */
  box?: HTMLElement;
  /** The others'. */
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

/**
 * A row brought into sight, as `scrollIntoView({ block: 'nearest' })` – also one out of sight,
 * not in the page yet: from its place in the list.
 */
export function revealMailRow(key: string): HTMLElement | null {
  const { rows, box: lists, list, tall } = state;
  const row = lists?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
  if (row) {
    row.scrollIntoView({ block: 'nearest' });
    return row;
  }
  // The pinned ones are all in the page.
  const others = rows.filter((each) => !each.pinned);
  const at = others.findIndex((each) => each.key === key);
  if (!list || at < 0) return null;
  const { height, gap } = mailRowSize(tall);
  const top = list.getBoundingClientRect().top + at * (height + gap);
  const bottom = top + height;
  const box = overflowingBoxOf(list);
  const sight = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const under = sight.top + Math.min(rows.length - others.length, PINNED_IN_SIGHT) * (height + gap);
  const by = top < under ? top - under : bottom > sight.bottom ? bottom - sight.bottom : 0;
  if (by) (box ?? window).scrollBy(0, by);
  return null;
}
