import { Navigate, Outlet, useLocation } from 'react-router';
import { routes } from '@/lib/routes';
import { CenteredMessage } from '@/shell/CenteredMessage';
import { useMe } from '@/lib/api';
import { accountGate } from './lib/gate';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/loading-state';

/**
 * Layout route of the member area: renders its pages only for signed-in accounts.
 */
export function Component() {
  const me = useMe();
  const location = useLocation();
  const state = accountGate(me);

  if (state === 'login') {
    return (
      <Navigate to={routes.login(location.pathname + location.search + location.hash)} replace />
    );
  }
  if (state === 'error') {
    return (
      <CenteredMessage title="Das hat nicht geklappt" message={me.error?.message ?? ''}>
        <Button variant="outline" onPress={() => void me.refetch()} size="lg">
          Erneut versuchen
        </Button>
      </CenteredMessage>
    );
  }
  if (state === 'loading') return <LoadingState fullPage />;
  return <Outlet />;
}
