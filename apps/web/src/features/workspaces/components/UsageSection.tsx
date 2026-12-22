import type { Workspace } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';

/** Settings: members and storage of the workspace. */
export function UsageSection({ workspace }: { workspace: Workspace }) {
  const { usage } = workspace;
  return (
    <SettingGroup id="nutzung" title="Nutzung">
      <SettingRow label="Mitglieder">
        <SettingValue>{usage.members}</SettingValue>
      </SettingRow>
      <SettingRow label="Speicher">
        <SettingValue>{formatFileSize(usage.storageBytes)}</SettingValue>
      </SettingRow>
    </SettingGroup>
  );
}
