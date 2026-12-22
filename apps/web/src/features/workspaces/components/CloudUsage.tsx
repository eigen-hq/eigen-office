import type { ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { formatFileSize, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useCloudOverview } from '@/lib/api';
import { FieldError } from '@/components/ui/field';
import { Link } from '@/components/ui/link';
import { Progress } from '@/components/ui/progress';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';

/**
 * „Speicher“: what the workspace takes, and for admins what of it is what, then which area's files
 * – the largest first, every bar its share of the whole. What takes nothing is
 * left out; what is open to others is said even when nothing is.
 */
export function CloudUsage({ workspace }: { workspace: Workspace }) {
  return (
    <SettingGroup id="nutzung" title="Speicher">
      {workspace.role === 'admin' ? (
        <Evaluation workspaceId={workspace.id} />
      ) : (
        <SettingRow label="Belegt">
          <SettingValue>{formatFileSize(workspace.usage.storageBytes)}</SettingValue>
        </SettingRow>
      )}
    </SettingGroup>
  );
}

function Evaluation({ workspaceId }: { workspaceId: string }) {
  const overview = useCloudOverview(workspaceId);
  if (overview.isError) return <FieldError>{overview.error.message}</FieldError>;
  // The rows stand from the start, their numbers come into them.
  if (!overview.data) return <SettingRow label="Belegt" />;
  const { storage, totals, byArea } = overview.data;
  const parts = [
    { name: 'Dateien', bytes: storage.fileBytes },
    { name: 'Mails', bytes: storage.mailBytes },
    { name: 'Anhänge', bytes: storage.attachmentBytes },
    { name: 'Papierkorb', bytes: storage.trashBytes },
  ]
    .filter((part) => part.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  const areas = byArea.filter((area) => area.files > 0).sort((a, b) => b.bytes - a.bytes);
  const whole = Math.max(1, storage.usedBytes);
  const open = [
    totals.links > 0 && pluralize(totals.links, 'Link nach außen', 'Links nach außen'),
    totals.shares > 0 && pluralize(totals.shares, 'Freigabe', 'Freigaben'),
  ].filter(Boolean);
  return (
    <>
      <SettingRow label="Belegt">
        <SettingValue>{formatFileSize(storage.usedBytes)}</SettingValue>
      </SettingRow>
      {parts.map((part) => (
        <SizeRow key={part.name} name={part.name} bytes={part.bytes} share={part.bytes / whole} />
      ))}
      {areas.map((area) => (
        <SizeRow
          key={area.areaId ?? 'own'}
          name={area.areaId ? `Bereich ${area.name}` : area.name}
          label={
            area.areaId ? (
              <Link href={routes.cloudAreaFiles(workspaceId, area.areaId)} className="truncate">
                {`Bereich ${area.name}`}
              </Link>
            ) : undefined
          }
          files={area.files}
          bytes={area.bytes}
          share={area.bytes / whole}
        />
      ))}
      <SettingRow label="Geteilt" words="Geteilt Links nach außen Freigaben">
        <SettingValue>{open.length > 0 ? open.join(' | ') : 'Nichts'}</SettingValue>
      </SettingRow>
    </>
  );
}

/** What something takes, and beside it its share as a bar – where the row has room for it. */
function SizeRow({
  name,
  label,
  files,
  bytes,
  share,
}: {
  name: string;
  /** Instead of the name alone: the way there. */
  label?: ReactNode;
  files?: number;
  bytes: number;
  share: number;
}) {
  return (
    <SettingRow label={label ?? <span className="truncate">{name}</span>} words={name}>
      <SettingValue>
        {files !== undefined && `${pluralize(files, 'Datei', 'Dateien')} | `}
        {formatFileSize(bytes)}
      </SettingValue>
      <Progress aria-label={name} value={share * 100} className="w-24 max-sm:hidden" />
    </SettingRow>
  );
}
