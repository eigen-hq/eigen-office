import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { appStart, appTitle, useCurrentApp, type AppId } from '@/lib/apps';
import { LogoHeader } from './LogoHeader';
import { IconTile } from '@/components/icon-tile';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface CenteredLayoutProps {
  /** Document title (`<title>`), e.g. "Anmelden | Slider" – „Slider“ becomes the app's name. */
  docTitle: string;
  /**
   * The app the page leads to (the login's `returnTo`): its logo, name and icon. Left out or
   * `null`: the app one is in – the one last open, else Cloud.
   */
  app?: AppId | null;
  /** Makes the header logo a link to that app's start. */
  logoHome?: boolean;
  /** Right end of the header, e.g. the account menu when signed in. */
  headerEnd?: ReactNode;
  /** Stacked with 16px gaps in a 440px column (banner, card, hint). */
  children: ReactNode;
  /** A 720px column for reading (privacy policy, imprint). */
  wide?: boolean;
}

/**
 * Shell of the standalone pages outside the app (login, join): logo header and a narrow column
 * that sits a little above the middle of the dot grid. They belong to no app and wear the one
 * they lead to.
 */
export function CenteredLayout({
  docTitle,
  app: leadsTo,
  logoHome = false,
  headerEnd,
  children,
  wide = false,
}: CenteredLayoutProps) {
  const current = useCurrentApp();
  const app = leadsTo ?? current;
  return (
    <div className="dot-grid flex min-h-full flex-col">
      <title>{appTitle(docTitle, app)}</title>
      <LogoHeader app={app} logoLink={logoHome ? appStart(app) : undefined} end={headerEnd} />
      <main
        className={cn(
          'flex flex-1 flex-col items-center px-4',
          // Narrow column: centred in the space left after a taller bottom padding, so it
          // sits a little above the middle. Reading column: starts near the top.
          wide ? 'pt-[clamp(8px,12vh,140px)] pb-16' : 'pt-6 pb-[clamp(24px,18vh,220px)]',
        )}
      >
        <div
          className={cn(
            'flex w-full flex-col gap-4',
            wide ? 'max-w-[720px]' : 'my-auto max-w-[440px]',
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}

interface CenteredCardProps {
  /** Shown in a 56px tile above the title. */
  icon: ReactNode;
  /** Small line above the title, e.g. "Einladung von …". */
  eyebrow?: ReactNode;
  title: ReactNode;
  message: ReactNode;
  /** 1 when the card is the page (login, join), 2 inside a page (no access). */
  headingLevel?: 1 | 2;
  /** `compact`: 20px gaps and fixed 32px sides (the no-access card inside "Neue Review"). */
  density?: 'default' | 'compact';
  /** Stable id for the heading (defaults to a generated one). */
  titleId?: string;
  /** Below the text: options, buttons, links. */
  children?: ReactNode;
}

/** Hero card of a standalone page: icon tile, title, message, then the actions. */
export function CenteredCard({
  icon,
  eyebrow,
  title,
  message,
  headingLevel = 1,
  density = 'default',
  titleId,
  children,
}: CenteredCardProps) {
  const generatedId = useId();
  const headingId = titleId ?? generatedId;
  // shadcn's Card as it ships; `compact` its small size. Centred: layout only.
  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      size={density === 'compact' ? 'sm' : 'default'}
      className="items-center text-center"
    >
      <CardHeader className="w-full justify-items-center gap-2">
        <IconTile size={56} tone="fg">
          {icon}
        </IconTile>
        {eyebrow && <p className="text-xs text-muted-foreground">{eyebrow}</p>}
        <CardTitle id={headingId} role="heading" aria-level={headingLevel}>
          {title}
        </CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      {children && (
        <CardContent className="flex w-full flex-col items-center gap-(--card-spacing)">
          {children}
        </CardContent>
      )}
    </Card>
  );
}
