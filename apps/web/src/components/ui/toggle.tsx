import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { ToggleButton as TogglePrimitive, type ToggleButtonProps } from 'react-aria-components';

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1 rounded-lg text-sm font-medium whitespace-nowrap transition-all outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted data-[state=on]:bg-muted dark:aria-invalid:ring-destructive/40 data-selected:bg-muted [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // In a page's head as the ghost button there; on, underlined as the tabs beside it, no ground
        // (`page-head`, index.css; the user, 2026-12-31).
        default:
          'bg-transparent page-head:text-(color:--head-ink) page-head:hover:text-foreground page-head:hover:bg-transparent page-head:data-selected:relative page-head:data-selected:bg-transparent page-head:aria-pressed:bg-transparent page-head:data-selected:text-foreground page-head:data-selected:after:absolute page-head:data-selected:after:inset-x-0 page-head:data-selected:after:h-0.5 page-head:data-selected:after:bg-foreground',
        outline: 'border border-input bg-transparent hover:bg-muted',
      },
      size: {
        default:
          'h-(--row-height) min-w-(--row-height) px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 page-head:data-selected:after:bottom-0',
        // 2px lower than itself: the line ends with its row, as the tabs'.
        sm: "h-7 min-w-7 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5 page-head:data-selected:after:-bottom-0.5",
        lg: 'h-9 min-w-9 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Toggle({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ToggleButtonProps & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
