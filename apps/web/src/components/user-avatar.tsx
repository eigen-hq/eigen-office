import type { Author } from '@slider/shared';
import type { ComponentProps, ReactNode } from 'react';
import { authorPicture } from '@/lib/author-picture';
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

/** What else an avatar takes goes to its box: a tooltip's trigger hands it its ref and listeners. */
interface AvatarProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** With its `id`, a person's own picture shows (Konto › Profil) where they chose one. */
  author: Pick<Author, 'name' | 'color' | 'type'> & { id?: string };
  size?: AvatarSize;
  /** The name on hover – only where it does not stand beside the picture (the user, 2026-12-26). */
  nativeTitle?: boolean;
  /** Another picture in the square instead of the one seeded by the name (a mail sender's initials). */
  picture?: string;
  /** Over the picture, inside its square (a sender's logo once it has loaded). */
  children?: ReactNode;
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
 * DiceBear avatar seeded by the name, so everyone has one; its initials if a
 * picture fails. A
 * deleted account shows a plain person icon – no avatar that could still point to who it was
 * (BER-145); the AI its own sign (the sparkles of „KI“) in white on a grey square.
 */
export function UserAvatar({
  author,
  size = 'sm',
  nativeTitle = false,
  picture,
  children,
  className,
  ...props
}: AvatarProps) {
  const own = usePersonPicture(author.type === 'owner' ? author.id : undefined);
  const src = picture ?? own ?? authorPicture(author);
  return (
    <Avatar
      size={size}
      // Square with round corners, as every mark (`SQUARE_AVATAR`; the user, 2026-12-19).
      className={cn('inline-flex', SQUARE_AVATAR, className)}
      title={nativeTitle ? author.name : undefined}
      {...props}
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
  /** Hovering an avatar shows the name (the "+n" chip lists the rest). */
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
  const rest = hidden.map((a) => a.name).join(', ');
  const named = (name: string) => (interactive ? { role: 'img', 'aria-label': name } : {});
  if (authors.length === 0) return null;

  return (
    <AvatarGroup
      className={cn('items-center', className)}
      // Each with its own name: a group. As one picture what is in it would not be read out.
      role={interactive ? 'group' : 'img'}
      aria-label={authors.map((a) => a.name).join(', ')}
    >
      {visible.map((author) => (
        <StackItem key={author.id} label={author.name} interactive={interactive}>
          <UserAvatar
            author={author}
            size={size}
            nativeTitle={!interactive}
            {...named(author.name)}
          />
        </StackItem>
      ))}
      {hidden.length > 0 && (
        <StackItem label={rest} interactive={interactive}>
          {/* The "+n" chip: shadcn's avatar group count. */}
          <AvatarGroupCount className="rounded-[25%]" {...named(rest)}>
            +{hidden.length}
          </AvatarGroupCount>
        </StackItem>
      )}
    </AvatarGroup>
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
