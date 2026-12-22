import type { ReactNode } from 'react';
import { Avatar, AvatarImage } from '@/components/ui/avatar';
import { generatedLandscape } from '@slider/shared/avatars';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { cn } from '@/lib/utils';

/**
 * A workspace's mark on shadcn's avatar, in its sizes: its uploaded logo, else a DiceBear
 * landscape seeded by its name (as people without a photo get a DiceBear avatar). `children` in
 * its place: a logo still being cut (`CropPanel`'s preview), round as the avatar's picture.
 */
export function WorkspaceMark({
  name,
  logoUrl,
  size = 'sm',
  className,
  children,
}: {
  name: string;
  logoUrl?: string | null;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
  children?: ReactNode;
}) {
  const src = logoUrl || generatedLandscape(name);
  return (
    <Avatar size={size} className={cn(SQUARE_AVATAR, className)} aria-hidden>
      {children ? (
        <span className="size-full overflow-hidden rounded-[25%]">{children}</span>
      ) : (
        // Its load state is the picture's: a new logo starts over.
        <AvatarImage key={src} src={src} alt="" draggable={false} />
      )}
    </Avatar>
  );
}
