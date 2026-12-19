import { animate, motionValue } from 'motion/react';

/*
 * Post's folder tabs: the list between two folders (the user, 2026-12-19). One value for a click
 * and a key (no dragging over the tabs any more – the user: a gimmick) – where the list stands between the folder shown and its
 * neighbour: 0 in place, 0.5 half way to the next tab (right), -0.5 half way to the one before.
 * The list follows it (`MailInbox`): pushed aside and fading, gone at the half, where the next
 * folder takes over from the other side.
 */
export const folderShift = motionValue(0);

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
