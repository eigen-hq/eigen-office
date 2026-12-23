import type { Workspace } from '@slider/shared';
import { APP_START, appTitle } from '@/lib/app';
import { AppHeader } from '@/shell/AppHeader';
import { PageHeader } from '@/components/page-header';
import { WorkspaceMark } from './WorkspaceMark';
import { PRODUCT_NAME } from '@slider/shared';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { LockSimpleIcon } from '@phosphor-icons/react';

/**
 * Every page of a workspace the instance admin blocked (BER-167): why nothing opens. What is in
 * it stays where it is; nothing was deleted.
 */
export function BlockedWorkspace({ workspace }: { workspace: Workspace }) {
  return (
    <div className="min-h-full pt-[env(safe-area-inset-top)]">
      <title>{appTitle(`${workspace.name} | Slider`)}</title>
      <AppHeader />
      <main className="flex justify-center px-4 pt-2 pb-16">
        <div className="flex w-full max-w-[720px] flex-col gap-6">
          <PageHeader
            title={workspace.name}
            leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size="lg" />}
            back={APP_START}
            truncate
          />
          <Alert>
            <LockSimpleIcon />
            <AlertTitle>Dieser Workspace ist gesperrt</AlertTitle>
            <AlertDescription>
              Die Person, die {PRODUCT_NAME} hier betreibt, hat ihn gesperrt. Was darin liegt, lässt
              sich gerade nicht öffnen, gelöscht wurde nichts. Wende dich an sie, wenn du glaubst,
              dass das ein Irrtum ist.
            </AlertDescription>
          </Alert>
        </div>
      </main>
    </div>
  );
}
