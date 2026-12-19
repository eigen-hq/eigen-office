import type { Author } from '@slider/shared';
import { UserAvatar } from '@/components/user-avatar';

/** „Anna schreibt …“ under the messages – a line that is always there, so nothing jumps. */
export function TypingLine({ people }: { people: readonly Author[] }) {
  const [first, ...more] = people;
  return (
    <p
      aria-live="polite"
      className="flex h-4 shrink-0 items-center gap-2 text-xs text-muted-foreground"
    >
      {first && (
        <>
          <UserAvatar author={first} size="sm" nativeTitle={false} />
          {more.length === 0
            ? `${first.name} schreibt …`
            : `${first.name} und ${more.length === 1 ? (more[0]?.name ?? '') : `${more.length} weitere`} schreiben …`}
        </>
      )}
    </p>
  );
}
