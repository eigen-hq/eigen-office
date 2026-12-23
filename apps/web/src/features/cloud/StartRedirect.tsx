import { Navigate, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { useCloud } from './hooks/useCloud';

/**
 * Cloud's own address: no page of its own since „Aktuell“ went (the user, 2026-12-18) – the first
 * place of the bar as it comes („Agenten“), with what the address asked for (`?neu=` …).
 */
export function Component() {
  const { workspace } = useCloud();
  const { search } = useLocation();
  return <Navigate to={{ pathname: routes.cloudAgents(workspace.id), search }} replace />;
}
