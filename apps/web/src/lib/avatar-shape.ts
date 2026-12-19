/**
 * Every avatar square with round corners – places, agents and people alike (the user,
 * 2026-12-19: „alle eckig“) – shadcn's avatar has only round: the same corners on its box,
 * its edge, its picture and its initials, a quarter of its size so they look alike at every size.
 */
export const SQUARE_AVATAR =
  'rounded-[25%] after:rounded-[25%] [&_[data-slot=avatar-image]]:rounded-[25%] [&_[data-slot=avatar-fallback]]:rounded-[25%]';
