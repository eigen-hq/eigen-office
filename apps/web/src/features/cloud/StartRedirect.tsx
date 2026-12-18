import { Navigate, useLocation } from 'react-router';
import { isSenderPath, routes } from '@/lib/routes';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's and Sender's own address: no page of its own since „Aktuell“ went (the user,
 * 2026-12-18) – the first place of the app's bar as it comes (Cloud „Agenten“, Sender
 * „Kontakte“), with what the address asked for (`?neu=` …).
 */
export function Component() {
  const { workspace } = useCloud();
  const { pathname, search } = useLocation();
  const to = isSenderPath(pathname)
    ? routes.cloudContacts(workspace.id)
    : routes.cloudAgents(workspace.id);
  return <Navigate to={{ pathname: to, search }} replace />;
}
