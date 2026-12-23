import { Outlet } from 'react-router';
import { installHere } from '@/lib/install';
import { InstallPage } from './components/InstallPage';

/**
 * Layout route before the account gate: in a phone's browser the way to install the web app, and
 * nothing else – before the login, as the installed app signs in for itself. Everywhere else its
 * pages.
 */
export function Component() {
  const phone = installHere();
  return phone ? <InstallPage phone={phone} /> : <Outlet />;
}
