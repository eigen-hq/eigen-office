import { cn } from '@/lib/utils';

/** The file list's rows: the icon's colour; the second one is picked. */
const FILES = [
  { y: 50, icon: 'var(--color-accent-blue)', name: 64 },
  { y: 68, icon: 'var(--primary)', name: 78 },
  { y: 86, icon: 'var(--color-accent-violet)', name: 56 },
  { y: 104, icon: 'var(--accent)', name: 70 },
] as const;
const PICKED = FILES[1];

/**
 * Login hero: what Cloud and Sender do in one picture – a list of files with one picked, sent
 * along in a message (Sender) as its attachment, and the answer coming back, on a faint white
 * glow. Decorative only.
 */
export function LoginHero({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 150"
      fill="none"
      aria-hidden
      className={cn('h-auto overflow-visible', className)}
    >
      <defs>
        <radialGradient id="login-hero-glow">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.09" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="76" rx="170" ry="80" fill="url(#login-hero-glow)" />

      {/* A folder's list behind, fanned out. */}
      <rect
        x="12"
        y="28"
        width="160"
        height="100"
        rx="10"
        transform="rotate(-6 12 28)"
        fill="var(--popover)"
        stroke="var(--muted)"
      />

      {/* Cloud: the files of a folder, its name on top, one picked. */}
      <g>
        <rect
          x="24"
          y="18"
          width="160"
          height="104"
          rx="10"
          fill="var(--muted)"
          stroke="var(--border)"
        />
        <rect x="38" y="30" width="54" height="6" rx="3" fill="var(--muted-foreground)" />
        <rect
          x="30"
          y={PICKED.y - 9}
          width="148"
          height="18"
          rx="5"
          fill="var(--primary)"
          fillOpacity="0.1"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        {FILES.map((file) => (
          <g key={file.y}>
            <rect x="38" y={file.y - 6} width="10" height="12" rx="2" fill={file.icon} />
            <rect
              x="54"
              y={file.y - 2}
              width={file.name}
              height="4"
              rx="2"
              fill="var(--muted-foreground)"
            />
            <rect x="148" y={file.y - 1.5} width="22" height="3" rx="1.5" fill="var(--accent)" />
          </g>
        ))}
      </g>

      {/* The picked file's way into the message. */}
      <g>
        <path
          d={`M178 ${PICKED.y}C196 ${PICKED.y} 196 81 214 81`}
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
      </g>

      {/* Sender: a message – who, two lines of text, the file attached. */}
      <g>
        <rect
          x="206"
          y="30"
          width="108"
          height="74"
          rx="12"
          fill="var(--popover)"
          stroke="var(--border)"
        />
        <circle cx="220" cy="44" r="6" fill="var(--color-accent-green)" />
        <rect x="231" y="42" width="36" height="4" rx="2" fill="var(--muted-foreground)" />
        <rect x="214" y="56" width="84" height="3" rx="1.5" fill="var(--accent)" />
        <rect x="214" y="63" width="60" height="3" rx="1.5" fill="var(--accent)" />
        <rect
          x="214"
          y="72"
          width="74"
          height="18"
          rx="6"
          fill="var(--muted)"
          stroke="var(--border)"
        />
        <rect x="219" y="76" width="8" height="10" rx="2" fill={PICKED.icon} />
        <rect x="231" y="79.5" width="44" height="3" rx="1.5" fill="var(--muted-foreground)" />
      </g>

      {/* The answer. */}
      <g>
        <rect x="240" y="112" width="72" height="20" rx="10" fill="var(--primary)" />
        <rect x="250" y="120.5" width="44" height="3" rx="1.5" fill="var(--primary-foreground)" />
      </g>
    </svg>
  );
}
