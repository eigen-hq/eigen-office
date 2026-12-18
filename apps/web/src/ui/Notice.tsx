import type { ReactNode } from 'react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from '@/components/icon';
import { Button } from '@/components/ui/button';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';
export type NoticeVariant = 'glass' | 'tinted' | 'plain' | 'inline';

const DEFAULT_ICONS: Record<NoticeTone, IconName | undefined> = {
  info: undefined,
  success: 'checkCircle',
  warning: 'warning',
  danger: 'error',
  neutral: undefined,
};

/** The tone stays on the icon (shadcn colours it as its text). */
const ICON_COLORS: Record<NoticeTone, string> = {
  info: 'text-info!',
  success: 'text-success!',
  warning: 'text-warning!',
  danger: '',
  neutral: '',
};

export interface NoticeProps {
  tone?: NoticeTone;
  /**
   * `glass` (setup page), `tinted` (login error, created invite), `plain` (hints inside a card):
   * shadcn's alert box for now – what each says stays at the call site for our own look later.
   * `inline`: no box, just icon and line (e.g. "browser has no passkeys").
   */
  variant?: NoticeVariant;
  /** `sm`: inside a card – shadcn's alert is one size; kept for our own look later. */
  size?: 'md' | 'sm';
  title?: ReactNode;
  /** Defaults per tone (success ✓, warning, danger ⓘ; none for info / neutral). `false` hides it. */
  icon?: IconName | false;
  /** Shows a close button (top right). */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Below the message, full width (e.g. a copy field). */
  footer?: ReactNode;
  /** `alert` for errors that appear after an action, `status` for confirmations. */
  role?: 'alert' | 'status';
  /** Fades in when it appears (no motion of its own now). */
  animated?: boolean;
  /** Layout only; the look comes from the props. */
  className?: string;
  children?: ReactNode;
}

/**
 * Callout box – shadcn's alert (`components/ui/alert.tsx`): icon, optional title, message, optional
 * dismiss and footer. `danger` is its `destructive` variant; `glass`, `tinted` and `plain` are its
 * default box (as shipped), `inline` the same without the box.
 */
export function Notice({
  tone = 'info',
  variant = 'glass',
  title,
  icon,
  onDismiss,
  dismissLabel = 'Schließen',
  footer,
  role,
  className,
  children,
}: NoticeProps) {
  const iconName = icon === false ? undefined : (icon ?? DEFAULT_ICONS[tone]);
  return (
    <Alert
      // Only where asked: a hint is no live region.
      role={role}
      variant={tone === 'danger' ? 'destructive' : 'default'}
      className={cn(variant === 'inline' && 'border-0 bg-transparent p-0', className)}
    >
      {iconName && <Icon name={iconName} className={ICON_COLORS[tone]} data-slot="icon" />}
      {title && <AlertTitle>{title}</AlertTitle>}
      {children && <AlertDescription>{children}</AlertDescription>}
      {footer && <div className="col-span-full mt-2">{footer}</div>}
      {onDismiss && (
        <AlertAction>
          <Button
            size="icon"
            aria-label={dismissLabel}
            onPress={onDismiss}
            variant="ghost"
            title={dismissLabel}
          >
            <Icon name="close" />
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}
