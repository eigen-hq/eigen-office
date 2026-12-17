import type { Author, CommentSource } from '@slider/shared';
import type { ReactNode } from 'react';
import { ringColor } from '@/lib/accent';
import { AI_ICON } from './ai-icon';
import { generatedAvatar } from '@/lib/generated-avatar';
import { usePersonPicture } from '@/lib/people-pictures';
import { GoogleSlidesMark } from './brand/GoogleSlidesMark';
import {
  Avatar as ShadcnAvatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from './shadcn/avatar';
import { cn } from './shadcn/utils';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';

export type AvatarSize = 16 | 18 | 20 | 24 | 28 | 32 | 36 | 64;

interface AvatarProps {
  /** With its `id`, a person's own picture shows (Konto › Profil) where they chose one. */
  author: Pick<Author, 'name' | 'color' | 'type'> & { id?: string };
  size?: AvatarSize;
  /**
   * Where an imported comment comes from: Google Slides' mark for Google comments (BER-157).
   * Absent or `app`: no badge.
   */
  source?: CommentSource;
  /** Native name tooltip; off where the caller shows its own. */
  nativeTitle?: boolean;
  /** Another picture in the circle instead of the one seeded by the name (a mail sender's initials). */
  picture?: string;
  /** Over the picture, inside the circle (a sender's logo once it has loaded). */
  children?: ReactNode;
  /** The person's pastel ring round the picture – only one's own avatar in the header has it. */
  ring?: boolean;
  className?: string;
}

/** shadcn's three avatar sizes, picked by ours (the px size itself stays ours). */
const shadcnSize = (size: AvatarSize) => (size <= 24 ? 'sm' : size >= 40 ? 'lg' : 'default');

/** First letters of the first two words – what shows if a picture does not load. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');

/**
 * UI kit "Avatar": shadcn's avatar (`ui/shadcn/avatar.tsx`) – the person's own picture, else a
 * DiceBear avatar seeded by the name, so everyone has one (authors of imported comments too); its
 * initials if a picture fails. One's own in the header has the person's pastel ring (`ring`). A
 * deleted account shows a plain person icon – no avatar that could still point to who it was
 * (BER-145); the AI its own sign (the sparkles of „KI“) in white on a grey circle.
 */
export function Avatar({
  author,
  size = 24,
  source = 'app',
  nativeTitle = true,
  picture,
  children,
  ring = false,
  className,
}: AvatarProps) {
  const own = usePersonPicture(author.type === 'owner' ? author.id : undefined);
  const src = picture ?? own ?? generatedAvatar(author.name);
  return (
    <ShadcnAvatar
      data-mark=""
      size={shadcnSize(size)}
      className={cn('inline-flex', className)}
      style={{ width: size, height: size }}
      title={nativeTitle ? author.name : undefined}
    >
      {author.type === 'ai' ? (
        <AvatarFallback className="bg-logo-grey">
          <Icon name={AI_ICON} size={Math.round(size * 0.6)} className="text-white" />
        </AvatarFallback>
      ) : author.type === 'deleted' ? (
        <AvatarFallback>
          <Icon name="person" size={Math.round(size * 0.66)} />
        </AvatarFallback>
      ) : (
        <>
          <AvatarImage
            // Its load state is the picture's: a new picture starts over.
            key={src}
            src={src}
            alt=""
            className={cn(ring && 'border-solid')}
            // The ring is the picture's own border, so ring and picture share one shape.
            style={
              ring
                ? { borderWidth: size >= 32 ? 2 : 1.5, borderColor: ringColor(author.color) }
                : undefined
            }
            draggable={false}
          />
          {/* Beside the name it stands for: not read out again. */}
          <AvatarFallback aria-hidden>{initials(author.name)}</AvatarFallback>
        </>
      )}
      {children}
      {source === 'gslides' && (
        <AvatarBadge
          className="-right-1 -bottom-1 bg-transparent ring-0"
          style={{ width: size * 0.6, height: size * 0.6 }}
          role="img"
          aria-label="aus Google Präsentationen"
        >
          {/* In a box: shadcn sizes (and on small avatars hides) a badge's own svg. */}
          <span className="flex size-full">
            <GoogleSlidesMark className="size-full" />
          </span>
        </AvatarBadge>
      )}
    </ShadcnAvatar>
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
 * UI kit "Avatar Stack": shadcn's avatar group – overlapping avatars with a "+n" overflow chip
 * (n ≥ 2).
 */
export function AvatarStack({
  authors,
  max = 4,
  size = 24,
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
          <Avatar
            author={author}
            size={size}
            nativeTitle={!interactive}
            className="ring-2 ring-background"
          />
        </StackItem>
      ))}
      {hidden.length > 0 && (
        <StackItem label={hidden.map((a) => a.name).join(', ')} interactive={interactive}>
          <AvatarOverflow count={hidden.length} size={size} />
        </StackItem>
      )}
    </AvatarGroup>
  );
}

export interface AvatarOverflowProps {
  /** How many people are not shown. */
  count: number;
  size?: AvatarSize;
  /** Native tooltip, e.g. the hidden names. */
  title?: string;
  /** Layout only (overlap margin); the look comes from the props. */
  className?: string;
}

/** The "+n" chip at the end of an avatar row: shadcn's avatar group count. */
export function AvatarOverflow({ count, size = 24, title, className }: AvatarOverflowProps) {
  return (
    <AvatarGroupCount
      className={cn(size <= 20 ? 'text-tiny' : size <= 28 && 'text-xs', className)}
      style={{ width: size, height: size }}
      title={title}
    >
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
    <Tooltip label={label} decorative display="flex">
      {children}
    </Tooltip>
  );
}
