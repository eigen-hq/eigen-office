/**
 * Places' marks (the workspace, areas) and agents square with round corners, people round
 * (the user, 2026-12-19: „eckig“, agents too) – shadcn's avatar has only round: the same corners on its box,
 * its edge, its picture and its initials, a quarter of its size so they look alike at every size.
 */
export const SQUARE_AVATAR =
  'rounded-[25%] after:rounded-[25%] [&_[data-slot=avatar-image]]:rounded-[25%] [&_[data-slot=avatar-fallback]]:rounded-[25%]';
