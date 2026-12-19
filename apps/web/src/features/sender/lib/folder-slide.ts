import { animate, motionValue } from 'motion/react';

/*
 * Post's folder tabs: the list between two folders (the user, 2026-12-19). One value for a click,
 * a key and a drag over the tabs – where the list stands between the folder shown and its
 * neighbour: 0 in place, 0.5 half way to the next tab (right), -0.5 half way to the one before.
 * The list follows it (`MailInbox`): pushed aside and fading, gone at the half, where the next
 * folder takes over from the other side.
 */
export const folderShift = motionValue(0);

/** Set while a drag over the tabs runs and a moment after: the press it ends picks nothing. */
let draggedUntil = 0;
export const folderDragging = () => performance.now() < draggedUntil;
export const holdFolderDrag = (ms = 0) => {
  draggedUntil = ms === Infinity ? Infinity : performance.now() + ms;
};

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Another folder picked by a click or a key: the list wipes out to one side, the folder changes
 * at the half (`show`), the new one wipes in from the other. `way` 1: its tab right of the shown
 * one, -1 left, 0 no motion („Weitere“).
 */
export function slideToFolder(way: number, show: () => void) {
  if (!way || reduced()) {
    folderShift.set(0);
    show();
    return;
  }
  void animate(folderShift, way * 0.5, { duration: 0.1, ease: 'easeIn' }).then(() => {
    show();
    folderShift.set(-way * 0.5);
    void animate(folderShift, 0, { duration: 0.12, ease: 'easeOut' });
  });
}

/** A drag let go: back in place – from wherever the list stands, as a spring. */
export function settleFolder() {
  if (reduced()) folderShift.set(0);
  else void animate(folderShift, 0, { type: 'spring', stiffness: 500, damping: 40 });
}
