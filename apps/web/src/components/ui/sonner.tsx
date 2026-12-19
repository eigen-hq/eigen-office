import { Toaster as Sonner, type ToasterProps } from 'sonner';

import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconInfoCircle,
  IconLoader2,
} from '@tabler/icons-react';
import { useThemePreference } from '@/lib/theme';

const Toaster = ({ ...props }: ToasterProps) => {
  // Ours: the app's theme choice (`lib/theme.ts`) – upstream reads next-themes'.
  const [theme] = useThemePreference();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      icons={{
        success: <IconCircleCheck className="size-4" />,
        info: <IconInfoCircle className="size-4" />,
        warning: <IconAlertTriangle className="size-4" />,
        error: <IconCircleX className="size-4" />,
        loading: <IconLoader2 className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: '',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
