import { useInstallationArrival } from '../hooks/useInstallations';

/**
 * Come from another installation: kept in this one's „Installationen“ for whoever is signed in
 * (`useInstallations`). Imported before the router is made, so the address is read first.
 */
export function InstallationArrival() {
  useInstallationArrival();
  return null;
}
