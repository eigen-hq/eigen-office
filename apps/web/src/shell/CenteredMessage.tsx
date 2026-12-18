import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AppLogo } from '@/features/cloud';
import { appStart, useCurrentApp, type AppId } from '@/lib/apps';
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';

/**
 * Full-page message on the dot grid: the logo of the app one is in (back to its start), title,
 * text, actions.
 */
export function CenteredMessage({
  app: given,
  title,
  message,
  children,
}: {
  /** The app it wears; the one one is in by default. */
  app?: AppId;
  title: string;
  message: string;
  children?: ReactNode;
}) {
  const current = useCurrentApp();
  const app = given ?? current;
  const home = appStart(app);
  return (
    <main className="dot-grid flex min-h-full flex-col items-center justify-center p-6">
      <Empty className="p-0">
        <EmptyHeader>
          <EmptyMedia>
            <Link to={home.to} aria-label={home.label} className="hover:opacity-80">
              <AppLogo app={app} />
            </Link>
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1} className="text-2xl">
            {title}
          </EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        {children && <EmptyContent>{children}</EmptyContent>}
      </Empty>
    </main>
  );
}
