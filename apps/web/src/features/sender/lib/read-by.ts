import type { AccountAuthor } from '@slider/shared';

/**
 * „Gelesen“ under one's last message: between two people just that, else by whom – up to three
 * by name, more counted, all of them in its title. `null` until someone has.
 */
export function readByLine(
  reads: Readonly<Record<string, number>>,
  seq: number,
  people: readonly AccountAuthor[],
  direct: boolean,
): { text: string; title: string } | null {
  const names = people.filter((person) => (reads[person.id] ?? 0) >= seq).map((one) => one.name);
  const [first] = names;
  if (!first) return null;
  const title = `Gelesen von ${names.join(', ')}`;
  if (direct) return { text: 'Gelesen', title };
  // One left over is named, too: „und 1 weiteren“ says no less than the name.
  const shown = names.length <= 3 ? names : [...names.slice(0, 2), `${names.length - 2} weiteren`];
  const text = `Gelesen von ${new Intl.ListFormat('de').format(shown)}`;
  return { text, title };
}
