import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { CenteredMessage } from '@/shell/CenteredMessage';
import { isModuleLoadError, reloadForNewBuild } from './chunk-reload';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? error.statusText
    : t('Ein unerwarteter Fehler ist aufgetreten.');

  useEffect(() => {
    // React Router logs only render errors; a page module that failed to load would leave no trace.
    if (!isRouteErrorResponse(error)) console.error('Route error:', error);
    // A page module the browser could not load: once more with a fresh page.
    if (isModuleLoadError(error)) reloadForNewBuild();
  }, [error]);

  return (
    <CenteredMessage title={t('Das hat nicht geklappt')} message={message}>
      <Button onPress={() => window.location.reload()} size="lg">
        {t('Neu laden')}
      </Button>
    </CenteredMessage>
  );
}
