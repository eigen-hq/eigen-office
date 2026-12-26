import { AppLogo } from '@/features/cloud';

/** The 60px header of pages outside the app shell (login, desktop sign-in): the app's logo. */
export function LogoHeader() {
  // The logo where `AppHeader` has it (the header's own padding): it doesn't move going from an
  // app to the login and back.
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between px-4">
      <AppLogo />
    </header>
  );
}
