import { Navigate, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's own address: no page of its own since „Aktuell“ went (the user, 2026-12-18) – on to
 * „Bereiche“ (the user, 2026-12-25), with what the address asked for (a file, a panel).
 */
export function Component() {
  const { workspace } = useCloud();
  const { search } = useLocation();
  return <Navigate to={{ pathname: routes.cloudAreas(workspace.id), search }} replace />;
}
