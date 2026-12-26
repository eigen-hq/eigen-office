import { AppLogo } from '@/features/cloud';

/** The 60px header of pages outside the app shell (login, desktop sign-in): the app's logo. */
export function LogoHeader() {
  return (
    <header className="flex h-[60px] shrink-0 items-center justify-between px-4">
      <AppLogo />
    </header>
  );
}
