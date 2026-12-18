import type { Workspace } from '@slider/shared';
import { appStart, useBackApp } from '@/lib/apps';
import { SettingsLayout } from '@/shell/layouts/SettingsLayout';
import { LeaveSection } from './WorkspaceSections';
import { WorkspaceMark } from './WorkspaceMark';
import { PRODUCT_NAME } from '@slider/shared';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Icon } from '@/components/icon';

/**
 * Every page of a workspace the instance admin blocked (BER-167): why nothing opens, and the
 * one thing left – leaving it. Its reviews stay where they are; nothing was deleted.
 */
export function BlockedWorkspace({ workspace, userId }: { workspace: Workspace; userId: string }) {
  // Back to the start of the app it was opened in (Cloud's files, Sender…), as „not found“ does.
  const back = appStart(useBackApp());
  return (
    <SettingsLayout
      docTitle={`${workspace.name} | Slider`}
      title={workspace.name}
      leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={40} />}
      back={back}
    >
      <Alert variant="warning">
        <Icon name="lock" />
        <AlertTitle>Dieser Workspace ist gesperrt</AlertTitle>
        <AlertDescription>
          Die Person, die {PRODUCT_NAME} hier betreibt, hat ihn gesperrt. Was darin liegt, lässt
          sich gerade nicht öffnen, gelöscht wurde nichts. Wende dich an sie, wenn du glaubst, dass
          das ein Irrtum ist.
        </AlertDescription>
      </Alert>
      <LeaveSection workspace={workspace} userId={userId} />
    </SettingsLayout>
  );
}
