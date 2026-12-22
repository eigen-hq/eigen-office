/**
 * Where a question opens („X löschen?“, `ConfirmDialog`): right where it was asked for, so the eye
 * stays there (the user, 2026-12-22). A menu's item is gone by then, so the menu notes its place as it
 * is picked (`askAt`); a button or a picked row (⌫) still has the focus.
 */
let picked: DOMRect | null = null;

const forget = () => {
  picked = null;
  window.removeEventListener('pointerdown', forget, true);
  window.removeEventListener('keydown', forget, true);
};

/** Notes the item just picked in a menu – until the next press or key. */
export function askAt(item: Element) {
  forget();
  picked = item.getBoundingClientRect();
  window.addEventListener('pointerdown', forget, true);
  window.addEventListener('keydown', forget, true);
}

export interface AskedPlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The place asked from: the item picked in a menu, else what has the focus; `null`: neither. */
export function askedAt(): AskedPlace | null {
  // Its top alone: the question lies where the item was, not under it.
  if (picked) return { left: picked.left, top: picked.top, width: picked.width, height: 0 };
  const at = document.activeElement;
  if (!at || at === document.body) return null;
  const { left, top, width, height } = at.getBoundingClientRect();
  // Not a place on the page: hidden, or a whole region of it.
  if (width === 0 || height === 0 || height > window.innerHeight / 2) return null;
  return { left, top, width, height };
}
