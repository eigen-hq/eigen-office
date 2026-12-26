import { useId, type ReactNode } from 'react';
import { appTitle } from '@/lib/app';
import { LogoHeader } from './LogoHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyMedia } from '@/components/ui/empty';

interface CenteredLayoutProps {
  /** Document title (`<title>`), e.g. "Anmelden | Slider" – „Slider“ becomes the app's name. */
  docTitle: string;
  /** Stacked with 16px gaps in a 440px column (banner, card, hint). */
  children: ReactNode;
}

/**
 * Shell of the standalone pages outside the app (login, desktop sign-in): logo header and a
 * narrow column that sits a little above the middle of the dot grid.
 */
export function CenteredLayout({ docTitle, children }: CenteredLayoutProps) {
  return (
    <div className="flex min-h-full flex-col pt-[env(safe-area-inset-top)]">
      <title>{appTitle(docTitle)}</title>
      <LogoHeader />
      {/* Centred in the space left after a taller bottom padding: a little above the middle. */}
      <main className="flex flex-1 flex-col items-center px-4 pt-6 pb-[clamp(24px,18vh,220px)]">
        <div className="my-auto flex w-full max-w-[440px] flex-col gap-4">{children}</div>
      </main>
    </div>
  );
}

interface CenteredCardProps {
  /** Shown in shadcn's media tile above the title. */
  icon: ReactNode;
  title: ReactNode;
  message: ReactNode;
  /** Below the text: options, buttons, links. */
  children?: ReactNode;
}

/** Hero card of a standalone page: icon tile, title, message, then the actions. */
export function CenteredCard({ icon, title, message, children }: CenteredCardProps) {
  const headingId = useId();
  // shadcn's Card as it ships. Centred: layout only.
  return (
    <Card role="region" aria-labelledby={headingId} className="items-center text-center">
      <CardHeader className="w-full justify-items-center">
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <CardTitle id={headingId} role="heading" aria-level={1}>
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
