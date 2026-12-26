import { useLayoutEffect, useRef, type RefObject } from 'react';
import { glideWithKeyboard } from '@/components/motion';

/** A list scrolled by no more than this (px) is still at its start. */
const START = 8;

/** The page's list, not a field or a row that scrolls in itself, nor a tab's picture going out. */
const isList = (page: HTMLElement, box: HTMLElement) =>
  box.clientHeight >= page.clientHeight / 2 && !box.closest('[inert]');

/** The list of the page that is scrolled; none: all of them are at their start. */
const scrolledList = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('.overflow-y-auto')].find(
    (box) => box.scrollTop > 0 && isList(page, box),
  );

/** The head folds or opens (`head-folded`, index.css), by where `list` stands. */
function fit(page: HTMLElement, list: HTMLElement | undefined, glide: boolean) {
  const folded = 'headFolded' in page.dataset;
  const top = list?.scrollTop ?? 0;
  // Folded, the page has the title's way more room: a list that would then stand at its start again
  // leaves the head open, or it went to and fro.
  const title = page.querySelector<HTMLElement>('[data-head-title]');
  const room = list ? list.scrollHeight - list.clientHeight - (title?.offsetTop ?? 0) : 0;
  const next = folded ? top > 0 : top > START && room > START;
  if (next === folded) return;
  const change = () => {
    if (next) page.dataset.headFolded = '';
    else delete page.dataset.headFolded;
  };
  // Over the keyboard the head is folded anyway.
  if (glide && !('keyboard' in document.documentElement.dataset)) glideWithKeyboard(change);
  else change();
}

/**
 * On a phone a page's title stands in the third row of its head, on its picture, while the list under
 * it is at its start, and in the first one, beside the page's buttons, once that is scrolled – so one
 * sees where one is (the user, 2026-12-26). A chat opens at its end: folded. Told by an attribute on
 * the page, so nothing is drawn anew while one scrolls. Every page scrolls in boxes of its own, so it
 * listens at the page. What scrolls by itself (a chat going to its newest message, a list put where it
 * was) folds the head at once, before it is painted; a finger or a wheel makes it glide.
 *
 * `at`: the page and its tab – another one's list may stand elsewhere. `on`: off, the head stays open.
 */
export function useHeadFold(page: RefObject<HTMLElement | null>, on: boolean, at: string) {
  const seen = useRef(false);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || !on) return;
    const tops = new WeakMap<HTMLElement, number>();
    let byHand = false;
    const list = scrolledList(root);
    if (list) tops.set(list, list.scrollTop);
    fit(root, list, seen.current);
    seen.current = true;
    const hand = () => {
      byHand = true;
    };
    const onScroll = ({ target: box }: Event) => {
      if (!(box instanceof HTMLElement)) return;
      const top = box.scrollTop;
      // Sideways only.
      if (top === (tops.get(box) ?? 0)) return;
      tops.set(box, top);
      if (isList(root, box)) fit(root, box, byHand);
    };
    const listen = { capture: true, passive: true };
    root.addEventListener('touchstart', hand, listen);
    root.addEventListener('wheel', hand, listen);
    root.addEventListener('scroll', onScroll, listen);
    return () => {
      root.removeEventListener('touchstart', hand, listen);
      root.removeEventListener('wheel', hand, listen);
      root.removeEventListener('scroll', onScroll, listen);
    };
  }, [page, on, at]);
  // Turned into a page whose head stays (or a wide window's): open.
  useLayoutEffect(() => {
    if (!on) delete page.current?.dataset.headFolded;
  }, [page, on]);
}
