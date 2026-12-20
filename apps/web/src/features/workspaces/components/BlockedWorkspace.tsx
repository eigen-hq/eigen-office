import type { Workspace } from '@slider/shared';
import { appStart, useBackApp } from '@/lib/apps';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { WorkspaceMark } from './WorkspaceMark';
import { PRODUCT_NAME } from '@slider/shared';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { LockSimpleIcon } from '@phosphor-icons/react';

/**
 * Every page of a workspace the instance admin blocked (BER-167): why nothing opens. What is in
 * it stays where it is; nothing was deleted.
 */
export function BlockedWorkspace({ workspace }: { workspace: Workspace }) {
  // Back to the start of the app it was opened in (Cloud's files, Sender…), as „not found“ does.
  const back = appStart(useBackApp());
  return (
    <SettingsLayout
      docTitle={`${workspace.name} | Slider`}
      title={workspace.name}
      leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size="lg" />}
      back={back}
    >
      <Alert>
        <LockSimpleIcon />
        <AlertTitle>Dieser Workspace ist gesperrt</AlertTitle>
        <AlertDescription>
          Die Person, die {PRODUCT_NAME} hier betreibt, hat ihn gesperrt. Was darin liegt, lässt
          sich gerade nicht öffnen, gelöscht wurde nichts. Wende dich an sie, wenn du glaubst, dass
          das ein Irrtum ist.
        </AlertDescription>
      </Alert>
    </SettingsLayout>
  );
}
