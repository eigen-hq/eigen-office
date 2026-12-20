import type { Author } from '@slider/shared';
import type { ReactNode } from 'react';
import { ringColor } from '@/lib/accent';
import { generatedAvatar, generatedInitials } from '@/lib/generated-avatar';
import { usePersonPicture } from '@/lib/people-pictures';
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipTrigger } from '@/components/ui/tooltip';
import { SparkleIcon, UserIcon } from '@phosphor-icons/react';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';

/** shadcn's three avatar sizes. */
export type AvatarSize = 'sm' | 'default' | 'lg';

interface AvatarProps {
  /** With its `id`, a person's own picture shows (Konto › Profil) where they chose one. */
  author: Pick<Author, 'name' | 'color' | 'type'> & { id?: string };
  size?: AvatarSize;
  /** Native name tooltip; off where the caller shows its own. */
  nativeTitle?: boolean;
  /** Another picture in the square instead of the one seeded by the name (a mail sender's initials). */
  picture?: string;
  /** Over the picture, inside its square (a sender's logo once it has loaded). */
  children?: ReactNode;
  /** The person's pastel ring round the picture – only one's own avatar in the header has it. */
  ring?: boolean;
  className?: string;
}

/** First letters of the first two words – what shows if a picture does not load. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');

/**
 * A person's avatar on shadcn's avatar (`components/ui/avatar.tsx`) – the person's own picture, else a
 * DiceBear avatar seeded by the name, so everyone has one (authors of imported comments too); its
 * initials if a picture fails. One's own in the header has the person's pastel ring (`ring`). A
 * deleted account shows a plain person icon – no avatar that could still point to who it was
 * (BER-145); the AI its own sign (the sparkles of „KI“) in white on a grey square.
 */
export function UserAvatar({
  author,
  size = 'sm',
  nativeTitle = true,
  picture,
  children,
  ring = false,
  className,
}: AvatarProps) {
  const own = usePersonPicture(author.type === 'owner' ? author.id : undefined);
  // Someone of a mail, not of the workspace (`mailAuthor`: `mail:` and the address): their
  // initials, as Post's mail view shows them (`MailAvatar`) – in its chat and groups alike.
  const mailAddress = author.id?.startsWith('mail:') ? author.id.slice('mail:'.length) : null;
  const src =
    picture ??
    own ??
    (mailAddress !== null
      ? generatedInitials(author.name, mailAddress)
      : generatedAvatar(author.name));
  return (
    <Avatar
      size={size}
      // Square with round corners, as every mark (`SQUARE_AVATAR`; the user, 2026-12-19).
      className={cn('inline-flex', SQUARE_AVATAR, className)}
      title={nativeTitle ? author.name : undefined}
    >
      {author.type === 'ai' ? (
        <AvatarFallback>
          <SparkleIcon className="size-3/5" />
        </AvatarFallback>
      ) : author.type === 'deleted' ? (
        <AvatarFallback>
          <UserIcon className="size-3/5" />
        </AvatarFallback>
      ) : (
        <>
          <AvatarImage
            // Its load state is the picture's: a new picture starts over.
            key={src}
            src={src}
            alt=""
            className={cn(ring && 'border-2 border-solid')}
            // The ring is the picture's own border, so ring and picture share one shape.
            style={ring ? { borderColor: ringColor(author.color) } : undefined}
            draggable={false}
          />
          {/* Beside the name it stands for: not read out again. */}
          <AvatarFallback aria-hidden>{initials(author.name)}</AvatarFallback>
        </>
      )}
      {children}
    </Avatar>
  );
}

interface AvatarStackProps {
  authors: readonly Author[];
  max?: number;
  size?: AvatarSize;
  /** Hovering an avatar lifts it and shows the name (the "+n" chip lists the rest). */
  interactive?: boolean;
  className?: string;
}

/**
 * Several people's avatars on shadcn's avatar group – overlapping avatars with a "+n" overflow chip
 * (n ≥ 2).
 */
export function AvatarStack({
  authors,
  max = 4,
  size = 'sm',
  interactive = false,
  className,
}: AvatarStackProps) {
  // A "+1" chip takes the slot the one avatar would need: show it instead, the chip starts at "+2".
  const shown = authors.length === max + 1 ? authors.length : max;
  const visible = authors.slice(0, shown);
  const hidden = authors.slice(shown);
  if (authors.length === 0) return null;

  return (
    <AvatarGroup
      className={cn('items-center', className)}
      role="img"
      aria-label={authors.map((a) => a.name).join(', ')}
    >
      {visible.map((author) => (
        <StackItem key={author.id} label={author.name} interactive={interactive}>
          <UserAvatar
            author={author}
            size={size}
            nativeTitle={!interactive}
            className="ring-2 ring-background"
          />
        </StackItem>
      ))}
      {hidden.length > 0 && (
        <StackItem label={hidden.map((a) => a.name).join(', ')} interactive={interactive}>
          <AvatarOverflow count={hidden.length} />
        </StackItem>
      )}
    </AvatarGroup>
  );
}

interface AvatarOverflowProps {
  /** How many people are not shown. */
  count: number;
  /** Native tooltip, e.g. the hidden names. */
  title?: string;
  /** Layout only (overlap margin); the look comes from the props. */
  className?: string;
}

/** The "+n" chip at the end of an avatar row: shadcn's avatar group count. */
function AvatarOverflow({ count, title, className }: AvatarOverflowProps) {
  return (
    <AvatarGroupCount className={cn('rounded-[25%]', className)} title={title}>
      +{count}
    </AvatarGroupCount>
  );
}

/** Interactive: the name in a tooltip over each avatar (the "+n" chip lists the rest). */
function StackItem({
  label,
  interactive,
  children,
}: {
  label: string;
  interactive: boolean;
  children: ReactNode;
}) {
  if (!interactive) return children;
  return (
    <TooltipTrigger>
      {children}
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
}
