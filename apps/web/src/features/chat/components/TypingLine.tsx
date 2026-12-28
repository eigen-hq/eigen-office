import type { Author } from '@slider/shared';
import { UserAvatar } from '@/components/user-avatar';
import { t } from '@/lib/i18n';

/** „Anna schreibt …“ under the last message, there only while someone does. */
export function TypingLine({ people }: { people: readonly Author[] }) {
  const [first, ...more] = people;
  if (!first) return null;
  return (
    <p className="flex shrink-0 items-center gap-2 pt-3 text-xs text-muted-foreground">
      <UserAvatar author={first} size="sm" />
      {more.length === 0
        ? t('{{name}} schreibt …', { name: first.name })
        : t('{{name}} und {{value}} schreiben …', {
            name: first.name,
            value:
              more.length === 1
                ? (more[0]?.name ?? '')
                : t('{{more}} weitere', { more: more.length }),
          })}
    </p>
  );
}
