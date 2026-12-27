import type { AccentColor } from '@slider/shared';
import { accentColor } from '@/lib/accent';
import type { TileSize } from '@/lib/preferences/tile-size';
import { cn } from '@/lib/utils';

/** What of the app a small picture of it shows – as it is set now, but for the choice it stands for. */
interface AppPictureProps {
  /** `page`: as the page is now; `system`: half light, half dark. */
  look?: 'light' | 'dark' | 'page' | 'system';
  /** The side bar with names, as icons alone, or left out. */
  sidebar?: 'open' | 'icons' | null;
  /** `auto`: half rows, half tiles. */
  view?: 'auto' | 'list' | 'tiles';
  /** Tiles this large, as many as there is room for; without it they fill the picture. */
  tileSize?: TileSize;
  /** One's own colour, on the row that is one's own. */
  color: AccentColor;
}

const LOOKS = {
  light: 'bg-white text-neutral-950',
  dark: 'bg-neutral-950 text-neutral-50',
  page: 'bg-background text-foreground',
};

const line = 'h-1 rounded-full bg-current';
const ROWS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-2/5'];

/**
 * The app in small, for „Einstellungen“ (the user, 2026-12-22: made for who sets it): one sees what
 * a choice does before it is made. Drawn from plain boxes in the text's colour, so it follows the
 * other settings at once – one's colour, light or dark, the side bar.
 */
export function AppPicture({ look = 'page', ...rest }: AppPictureProps) {
  if (look !== 'system') return <Window look={look} {...rest} />;
  return (
    <span className="relative block size-full">
      <Window look="light" {...rest} />
      <span className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
        <Window look="dark" {...rest} />
      </span>
    </span>
  );
}

function Window({
  look,
  sidebar = null,
  view = 'list',
  tileSize,
  color,
}: AppPictureProps & { look: keyof typeof LOOKS }) {
  return (
    <span className={cn('flex size-full', LOOKS[look])}>
      {sidebar && (
        <span
          className={cn(
            'flex shrink-0 flex-col justify-between bg-current/8 p-1.5',
            sidebar === 'open' ? 'w-8' : 'w-4.5',
          )}
        >
          {ROWS.map((width) => (
            <span key={width} className="flex h-2 items-center gap-0.5">
              <span className="size-1.5 shrink-0 rounded-xs bg-current/50" />
              {sidebar === 'open' && <span className={cn(line, 'opacity-30', width)} />}
            </span>
          ))}
        </span>
      )}
      <span className="flex min-w-0 flex-1 gap-1.5 p-1.5">
        {view !== 'tiles' && <Rows color={color} />}
        {view !== 'list' && <Tiles color={color} half={view === 'auto'} size={tileSize} />}
      </span>
    </span>
  );
}

function Rows({ color }: { color: AccentColor }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col justify-between">
      {ROWS.map((width, index) => (
        <span key={width} className="flex items-center gap-1">
          <span
            className="size-2 shrink-0 rounded-full bg-current/25"
            style={index === 1 ? { background: accentColor(color) } : undefined}
          />
          <span className={cn(line, 'opacity-30', width)} />
        </span>
      ))}
    </span>
  );
}

/** As the tiles themselves, each size of the same shape. */
const TILE_SHAPES: Record<TileSize, string> = {
  small: 'auto-rows-[0.5rem] grid-cols-4',
  normal: 'auto-rows-[0.75rem] grid-cols-3',
  large: 'auto-rows-[1.125rem] grid-cols-2',
};

function Tiles({
  color,
  half,
  size,
}: {
  color: AccentColor;
  half: boolean;
  size: TileSize | undefined;
}) {
  return (
    <span
      className={cn(
        'grid min-w-0 flex-1 gap-1',
        half ? 'grid-cols-2' : 'grid-cols-3',
        size && ['overflow-hidden', TILE_SHAPES[size]],
      )}
    >
      {Array.from({ length: size ? 16 : half ? 4 : 6 }, (_, index) => (
        <span
          key={index}
          className="rounded-xs bg-current/20"
          style={index === 1 ? { background: accentColor(color) } : undefined}
        />
      ))}
    </span>
  );
}
