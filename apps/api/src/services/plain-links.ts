/**
 * Whether the addresses in a to-do's description or an event's notes stay plain links
 * (`plain_links`): a preview asks an address as soon as it is on screen, and one an AI was talked
 * into writing could carry what it knows to someone outside. Set once an AI wrote the words; a
 * person's change keeps it (its addresses may still stand there) until nothing is left of them.
 * `text` undefined: not changed.
 */
export function plainLinksAfter(text: string | undefined, byAi: boolean): { plainLinks?: boolean } {
  if (text === undefined) return {};
  if (!text.trim()) return { plainLinks: false };
  return byAi ? { plainLinks: true } : {};
}
