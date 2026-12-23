import type { Author } from '@slider/shared';
import { UserAvatar } from '@/components/user-avatar';

/** „Anna schreibt …“ under the last message, there only while someone does. */
export function TypingLine({ people }: { people: readonly Author[] }) {
  const [first, ...more] = people;
  if (!first) return null;
  return (
    <p className="flex shrink-0 items-center gap-2 pt-3 text-xs text-muted-foreground">
      <UserAvatar author={first} size="sm" nativeTitle={false} />
      {more.length === 0
        ? `${first.name} schreibt …`
        : `${first.name} und ${more.length === 1 ? (more[0]?.name ?? '') : `${more.length} weitere`} schreiben …`}
    </p>
  );
}
