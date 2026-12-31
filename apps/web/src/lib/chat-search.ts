import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react';

/**
 * A chat's own search (`ViewSearch` „Chat durchsuchen“, right above it): typed into, the chat
 * shows only the messages the words stand in, each place marked, the newest one's first word in sight;
 * a click on one goes to the word in the whole chat. Agents' chats and conversations alike.
 */

const fold = (text: string) => text.toLocaleLowerCase('de');
/** The words looked for, each on its own: „wetter 7“ finds „Nummer 7 über das Wetter“. */
const wordsOf = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/** Every word looked for stands in `text`, in any order (case does not count). */
export function chatMatches(text: string, query: string) {
  const words = wordsOf(query);
  const folded = fold(text);
  return words.length > 0 && words.every((word) => folded.includes(word));
}

/** The marked places' name in CSS (`::highlight(chat-search)`, `styles/index.css`). */
const MARKED = 'chat-search';

/** This browser can mark places without touching the DOM (CSS Custom Highlight). */
export const canMark = () => typeof CSS !== 'undefined' && 'highlights' in CSS;

/**
 * Every place a word looked for stands under `root`, in reading order – a chat's marks, a page's
 * hits to step through (`PageRow`).
 */
export function matchRanges(root: Node, query: string): Range[] {
  const words = wordsOf(query);
  const ranges: Range[] = [];
  if (words.length === 0) return ranges;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = fold(node.nodeValue ?? '');
    // Folding may change a text's length (rare letters): such a node keeps no mark.
    if (text.length !== node.nodeValue?.length) continue;
    const here: Range[] = [];
    for (const word of words) {
      for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
        const range = new Range();
        range.setStart(node, at);
        range.setEnd(node, at + word.length);
        here.push(range);
      }
    }
    ranges.push(...here.sort((a, b) => a.startOffset - b.startOffset));
  }
  return ranges;
}

/**
 * Marks every place a word looked for stands under `box` – without touching what React drew (CSS Custom
 * Highlight): mentions, links and an answer's markdown stay as they are. Follows what changes
 * under it (an answer being written, older messages coming in) while the search is on.
 */
export function useMarkedMatches(box: RefObject<HTMLElement | null>, query: string) {
  useEffect(() => {
    const root = box.current;
    if (!root || wordsOf(query).length === 0 || !canMark()) return;
    const mark = () => {
      CSS.highlights.set(MARKED, new Highlight(...matchRanges(root, query)));
    };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(root, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      CSS.highlights.delete(MARKED);
    };
  }, [box, query]);
}

/** Scrolls `list` so that `range` stands in the middle of what shows of it, over the field at its foot. */
export function showRange(range: Range, list: HTMLElement, foot?: Element | null) {
  const word = range.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  // Under a phone's head, which lies over the list.
  const top = box.top + (parseFloat(getComputedStyle(list).scrollPaddingTop) || 0);
  const bottom = foot?.getBoundingClientRect().top ?? box.bottom;
  list.scrollTop += (word.top + word.bottom - top - bottom) / 2;
}

/** The first place in a message a word looked for stands – its whole box where none does (a mark within the word). */
export function firstMatch(message: Element, query: string) {
  const [first] = matchRanges(message, query);
  if (first) return first;
  const all = new Range();
  all.selectNode(message);
  return all;
}

/** How far `range` is from a point of the window. */
function wayTo(range: Range, x: number, y: number) {
  const { left, right, top, bottom } = range.getBoundingClientRect();
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/**
 * A hit clicked (not a link or button in it, no text being picked): the search goes and the
 * whole chat shows again, at the word clicked, else the one next to it (`show`). What was looked for stays marked
 * there (`marked`) until the next click in the chat (`letGo`) or the next search.
 */
export function useShowHit(
  chat: string,
  { query, clear }: { query: string; clear: () => void },
  show: (word: Range) => void,
) {
  const searching = query !== '';
  const [kept, setKept] = useState<{ chat: string; query: string } | null>(null);
  if (kept && (searching || kept.chat !== chat)) setKept(null);
  const asked = useRef<{ message: Element; word: Range } | null>(null);
  useLayoutEffect(() => {
    const hit = asked.current;
    if (!kept || !hit) return;
    asked.current = null;
    show(hit.word.startContainer.isConnected ? hit.word : firstMatch(hit.message, kept.query));
    // Once, as the whole chat shows again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept]);
  return {
    marked: searching ? query : (kept?.query ?? ''),
    letGo: kept ? () => setKept(null) : undefined,
    showHit: searching
      ? (event: MouseEvent) => {
          if ((event.target as Element).closest('a, button, input, textarea')) return;
          if (window.getSelection()?.isCollapsed === false) return;
          const { clientX: x, clientY: y, currentTarget: message } = event;
          const word = matchRanges(message, query).reduce(
            (next, range) => (wayTo(range, x, y) < wayTo(next, x, y) ? range : next),
            firstMatch(message, query),
          );
          asked.current = { message, word };
          setKept({ chat, query });
          clear();
        }
      : undefined,
  };
}
