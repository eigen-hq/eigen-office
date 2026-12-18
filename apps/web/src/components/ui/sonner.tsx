import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useThemePreference } from '@/lib/theme';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';

/** shadcn's `sonner.tsx`: our theme choice instead of next-themes, our icons instead of lucide. */
const Toaster = ({ ...props }: ToasterProps) => {
  // „System“ is resolved by sonner itself, as `lib/theme.ts` does for `<html data-theme>`.
  const [theme] = useThemePreference();

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      icons={{
        success: <Icon name="checkCircle" className="size-4" />,
        info: <Icon name="info" className="size-4" />,
        warning: <Icon name="warning" className="size-4" />,
        error: <Icon name="error" className="size-4" />,
        loading: <Spinner className="size-4" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'cn-toast',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
