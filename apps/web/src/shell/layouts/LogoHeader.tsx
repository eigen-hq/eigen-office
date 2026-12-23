import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { AppLogo } from '@/features/cloud';

/**
 * The 60px header of pages outside the app shell (login, join, setup): the app's logo,
 * optionally a link home, and something at the right end (the account menu).
 */
export function LogoHeader({
  logoLink,
  end,
}: {
  /** Makes the logo a link, e.g. `APP_START`. */
  logoLink?: { to: To; label: string };
  end?: ReactNode;
}) {
  // The logo where `AppHeader` has it (the header's own padding): it doesn't move going from an
  // app to the login, an invitation or the setup and back.
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between px-4">
      {logoLink ? (
        <Link to={logoLink.to} aria-label={logoLink.label}>
          <AppLogo />
        </Link>
      ) : (
        <AppLogo />
      )}
      {end}
    </header>
  );
}
