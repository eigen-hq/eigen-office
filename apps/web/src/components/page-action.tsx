import type { ReactNode, Ref } from 'react';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { Button } from '@/components/ui/button';
import { useInBar } from '@/lib/path-end';

interface PageActionProps {
  icon: ReactNode;
  /** Its name, and its tooltip where it is an icon alone. */
  label: string;
  /** Under its icon in the phone's bar, short. */
  word: string;
  title?: string;
  /** Something is picked there, or it is open: on its ground. */
  on?: boolean;
  isDisabled?: boolean;
  onPress?: () => void;
  'aria-expanded'?: boolean;
  ref?: Ref<HTMLButtonElement>;
  className?: string;
}

/**
 * One thing to do on the page: shadcn's ghost icon button in the head, and in the bar beside the
 * phone's folded one (`BarActions`, `PageTools`) icon over word, as the places' own.
 */
export function PageAction({
  icon,
  label,
  word,
  title = label,
  on = false,
  className,
  ...props
}: PageActionProps) {
  const inBar = useInBar();
  return inBar ? (
    <BottomNavAction icon={icon} aria-label={label} isOn={on} className={className} {...props}>
      {word}
    </BottomNavAction>
  ) : (
    <Button
      variant={on && props['aria-expanded'] === undefined ? 'secondary' : 'ghost'}
      size="icon"
      aria-label={label}
      title={title}
      className={className}
      {...props}
    >
      {icon}
    </Button>
  );
}
