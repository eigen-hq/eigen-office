import type { AccountAuthor } from '@slider/shared';
import { locale, t } from '@/lib/i18n';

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
  const title = t('Gelesen von {{names}}', { names: names.join(', ') });
  if (direct) return { text: t('Gelesen'), title };
  // One left over is named, too: „und 1 weiteren“ says no less than the name.
  const shown =
    names.length <= 3
      ? names
      : [...names.slice(0, 2), t('{{value}} weiteren', { value: names.length - 2 })];
  const text = t('Gelesen von {{shown}}', { shown: new Intl.ListFormat(locale).format(shown) });
  return { text, title };
}
