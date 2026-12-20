import { Toaster as Sonner, type ToasterProps } from 'sonner';

import {
  CheckCircleIcon,
  InfoIcon,
  SpinnerGapIcon,
  WarningIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import { useThemePreference } from '@/lib/theme';

const Toaster = ({ ...props }: ToasterProps) => {
  // Ours: the app's theme choice (`lib/theme.ts`) – upstream reads next-themes'.
  const [theme] = useThemePreference();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      icons={{
        success: <CheckCircleIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <WarningIcon className="size-4" />,
        error: <XCircleIcon className="size-4" />,
        loading: <SpinnerGapIcon className="size-4 animate-spin" />,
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
