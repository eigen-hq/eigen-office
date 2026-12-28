import { Navigate } from 'react-router';
import { routes } from '@/lib/routes';
import { useAccount } from '@/features/auth';
import { CenteredMessage } from '@/shell/CenteredMessage';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { useSignOut } from './hooks/useSignOut';
import { pickWorkspace, readLastWorkspaceId } from './lib/last-workspace';
import { SignOutIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * `/`: opens Cloud in the last used workspace. Every login of the platform puts its person into
 * the company's workspace – without one (a sign-in that went wrong) only signing in again helps.
 */
export function Component() {
  const { workspaces } = useAccount();
  const signOut = useSignOut();
  const target = pickWorkspace(workspaces, readLastWorkspaceId());
  if (target) return <Navigate to={routes.cloud(target.id)} replace />;
  return (
    <CenteredMessage
      title={t('Noch kein Workspace')}
      message={t(
        'Dein Konto gehört noch zu keinem Workspace. Melde dich ab und wieder an – dabei kommst du in den Workspace eurer Firma.',
      )}
    >
      <Button variant="outline" isPending={signOut.busy} onPress={() => signOut.signOutAll()}>
        <SignOutIcon data-icon="inline-start" />
        {t('Abmelden')}
      </Button>
      {signOut.failed && <FieldError>{signOut.failed}</FieldError>}
      {signOut.dialog}
    </CenteredMessage>
  );
}
