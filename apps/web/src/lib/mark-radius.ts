/**
 * The corners of a square mark – a workspace's, an area's, an agent's picture, a person's avatar: a quarter of its
 * side (24 → 6, 32 → 8, 40 → 10), the same on every one of them at every size.
 */
export const markRadius = (size: number) => size / 4;
