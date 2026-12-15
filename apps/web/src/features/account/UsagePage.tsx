import { useSearchParams } from 'react-router';
import { useWorkspaceUsage } from '@/lib/api';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { useAccount } from '@/features/auth';
import { APP_SCOPES, appScopeOf, type AppScope } from '@/lib/apps';
import { AppTabs } from '@/shell/AppTabs';
import {
  CloudUsage,
  pickWorkspace,
  readLastWorkspaceId,
  UsageOverview,
} from '@/features/workspaces';
import { ErrorText, Icon, LoadingState, Section } from '@/ui';

/**
 * `/nutzung` – "Nutzung" (BER-151): members, presentations and storage of one workspace.
 * `?workspace=<id>` picks it (else the last used one, else the first).
 */
export function Component() {
  const { workspaces } = useAccount();
  const [searchParams, setSearchParams] = useSearchParams();
  // Asked for by name, a workspace shows even when blocked (BER-167); otherwise the last used
  // open one.
  const requested = searchParams.get('workspace');
  const workspace =
    workspaces.find((candidate) => candidate.id === requested) ??
    pickWorkspace(workspaces, readLastWorkspaceId());
  // `?app=cloud|slider`: one app's part; else the whole workspace.
  const scope = appScopeOf(searchParams.get('app'));
  const usage = useWorkspaceUsage(workspace?.id ?? null);

  return (
    <SettingsLayout
      docTitle="Nutzung | Slider"
      title="Nutzung"
      leading={<Icon name="cloud" size={32} className="text-fg-muted" />}
      back="app"
    >
      {!workspace ? (
        <Section title="Kein Workspace" description="Du bist in keinem Workspace." />
      ) : (
        <>
          <AppTabs<AppScope>
            label="Gesamt oder eine App"
            value={scope}
            onChange={(next) =>
              setSearchParams((params) => {
                if (next === 'all') params.delete('app');
                else params.set('app', next);
                return params;
              })
            }
            segments={APP_SCOPES}
          />
          {usage.isPending ? (
            <LoadingState padding="lg" />
          ) : usage.isError ? (
            <ErrorText role="alert">{usage.error.message}</ErrorText>
          ) : scope === 'cloud' ? (
            <CloudUsage
              key={workspace.id}
              workspaceId={workspace.id}
              admin={workspace.role === 'admin'}
              fileBytes={usage.data.storage.files}
            />
          ) : (
            <UsageOverview key={workspace.id} details={usage.data} scope={scope} />
          )}
        </>
      )}
    </SettingsLayout>
  );
}
