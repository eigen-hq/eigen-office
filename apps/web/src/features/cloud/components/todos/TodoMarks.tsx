import type { TodoPriority, TodoStatus } from '@slider/shared';
import {
  CheckCircleIcon,
  CircleDashedIcon,
  CircleHalfIcon,
  CircleIcon,
  XCircleIcon,
  type Icon,
  type IconWeight,
} from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

/**
 * A to-do's status as Phosphor's circles (the user, 2026-12-21), as Linear marks them: dashed
 * (backlog: parked), empty (to do), half (in progress), filled with a tick (done), crossed out
 * (dropped) – in the brand's colours, backlog grey.
 */
const STATUS_ICONS: Record<
  TodoStatus,
  { Icon: Icon; tone: string; ground: string; weight: IconWeight }
> = {
  backlog: {
    Icon: CircleDashedIcon,
    tone: 'text-muted-foreground',
    ground: 'bg-muted-foreground/10',
    weight: 'bold',
  },
  todo: { Icon: CircleIcon, tone: 'text-accent-blue', ground: 'bg-accent-blue/10', weight: 'bold' },
  in_progress: {
    Icon: CircleHalfIcon,
    tone: 'text-accent-yellow',
    ground: 'bg-accent-yellow/10',
    weight: 'fill',
  },
  done: {
    Icon: CheckCircleIcon,
    tone: 'text-accent-green',
    ground: 'bg-accent-green/10',
    weight: 'fill',
  },
  canceled: {
    Icon: XCircleIcon,
    tone: 'text-accent-red',
    ground: 'bg-accent-red/10',
    weight: 'bold',
  },
};

/** A status's colour as a faint ground – the board's column (the user, 2026-12-21), see-through as each. */
export const statusGround = (status: TodoStatus) => STATUS_ICONS[status].ground;

/** `muted`: grey whatever its status – a to-do still in the Eingang, not taken in yet. */
export function StatusMark({
  status,
  size = 14,
  muted = false,
}: {
  status: TodoStatus;
  size?: number;
  muted?: boolean;
}) {
  const { Icon, tone, weight } = STATUS_ICONS[status];
  return (
    <Icon
      size={size}
      weight={weight}
      aria-hidden
      className={cn('shrink-0', muted ? 'text-muted-foreground' : tone)}
    />
  );
}

/**
 * Its priority as Jira's and Linear's marks: low a flat line, medium a roof (both plain grey),
 * high a double roof, urgent a filled box with „!“; none three faint dashes.
 */
export function PriorityMark({ priority, size = 14 }: { priority: TodoPriority; size?: number }) {
  const tone = {
    0: 'text-muted-foreground',
    1: 'text-destructive',
    2: 'text-amber-600',
    3: 'text-muted-foreground',
    4: 'text-muted-foreground',
  }[priority];
  return (
    <svg
      viewBox="0 0 14 14"
      width={size}
      height={size}
      aria-hidden
      className={cn('shrink-0', tone)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {priority === 0 && <path d="M2 7h1.5M6.25 7h1.5M10.5 7H12" />}
      {priority === 4 && <path d="M2.5 7h9" />}
      {priority === 3 && <path d="M2.5 9.25 7 4.75l4.5 4.5" />}
      {priority === 2 && <path d="M2.5 7.5 7 3l4.5 4.5M2.5 11.5 7 7l4.5 4.5" />}
      {priority === 1 && (
        <>
          <rect x={1} y={1} width={12} height={12} rx={3.5} fill="currentColor" stroke="none" />
          <path d="M7 3.9v3.9" stroke="var(--background)" strokeWidth={1.8} />
          <circle cx={7} cy={10.1} r={1} fill="var(--background)" stroke="none" />
        </>
      )}
    </svg>
  );
}
