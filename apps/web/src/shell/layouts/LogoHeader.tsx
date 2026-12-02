import { useEffect, type ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { AppLogo } from '@/features/cloud';
import { showAppIcon, type AppId } from '@/lib/apps';

/**
 * The 60px header of pages outside the app shell (login, join, setup): the logo of the app the
 * page wears – the tab's icon and manifest follow it –, optionally a link home, and something at
 * the right end (the account menu).
 */
export function LogoHeader({
  app,
  logoLink,
  end,
}: {
  app: AppId;
  /** Makes the logo a link, e.g. `{ to: routes.reviews(), label: 'Slider' }`. */
  logoLink?: { to: To; label: string };
  end?: ReactNode;
}) {
  useEffect(() => showAppIcon(app), [app]);
  // The logo where `AppHeader` has it (`lg:ml-[7px]`): it doesn't move going from an app to the
  // login, an invitation or the setup and back.
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between px-4">
      {logoLink ? (
        <Link
          to={logoLink.to}
          aria-label={logoLink.label}
          className="transition-opacity hover:opacity-80 lg:ml-[7px]"
        >
          <AppLogo app={app} />
        </Link>
      ) : (
        <AppLogo app={app} className="lg:ml-[7px]" />
      )}
      {end}
    </header>
  );
}
