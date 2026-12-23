import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AppLogo } from '@/features/cloud';
import { APP_START } from '@/lib/app';
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';

/**
 * Full-page message on the dot grid: the app's logo (back to its start), title, text, actions.
 */
export function CenteredMessage({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-full flex-col items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia>
            <Link to={APP_START.to} aria-label={APP_START.label}>
              <AppLogo />
            </Link>
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1}>
            {title}
          </EmptyTitle>
          <EmptyDescription>{message}</EmptyDescription>
        </EmptyHeader>
        {children && <EmptyContent>{children}</EmptyContent>}
      </Empty>
    </main>
  );
}
