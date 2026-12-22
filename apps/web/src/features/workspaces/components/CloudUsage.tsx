import type { Workspace } from '@slider/shared';
import { areaColor } from '@/lib/accent';
import { formatFileSize, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useCloudOverview } from '@/lib/api';
import { FieldError } from '@/components/ui/field';
import { Link } from '@/components/ui/link';
import { SettingGroup, SettingRow, SettingValue } from '@/components/settings';
import { cn } from '@/lib/utils';

/**
 * „Speicher“: what the workspace takes, and for admins what of it is what – one bar in its parts –,
 * which area's files are the largest, and what is open to others, said even when nothing is.
 */
export function CloudUsage({ workspace }: { workspace: Workspace }) {
  if (workspace.role === 'admin') return <Evaluation workspaceId={workspace.id} />;
  return (
    <SettingGroup id="nutzung" title="Speicher" named={false}>
      <SettingRow label="Belegt">
        <SettingValue>{formatFileSize(workspace.usage.storageBytes)}</SettingValue>
      </SettingRow>
    </SettingGroup>
  );
}

/** The bar's parts, the largest darkest. */
const SHADES = ['bg-foreground', 'bg-foreground/60', 'bg-foreground/35', 'bg-foreground/15'];

function Evaluation({ workspaceId }: { workspaceId: string }) {
  const overview = useCloudOverview(workspaceId);
  if (overview.isError) return <FieldError className="px-2">{overview.error.message}</FieldError>;
  // The row stands from the start, its number comes into it.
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
  return (
    <>
      <SettingGroup id="nutzung" title="Speicher" named={false}>
        <SettingRow
          words="Speicher Belegt"
          label={
            <span className="text-xl font-semibold">
              {formatFileSize(storage.usedBytes)}{' '}
              <span className="text-sm font-normal text-muted-foreground">belegt</span>
            </span>
          }
        />
        {parts.length > 0 && (
          <div aria-hidden className="flex h-8 items-center gap-0.5 px-2">
            {parts.map((part, index) => (
              <span
                key={part.name}
                className={cn(
                  'h-2 min-w-1 first:rounded-l-full last:rounded-r-full',
                  SHADES[index],
                )}
                style={{ flexGrow: part.bytes, flexBasis: 0 }}
              />
            ))}
          </div>
        )}
        {parts.map((part, index) => (
          <SettingRow
            key={part.name}
            words={part.name}
            label={
              <>
                <span aria-hidden className={cn('size-2 rounded-full', SHADES[index])} />
                {part.name}
              </>
            }
          >
            <SettingValue>{formatFileSize(part.bytes)}</SettingValue>
          </SettingRow>
        ))}
      </SettingGroup>
      {areas.length > 0 && (
        <SettingGroup id="nutzung-bereiche" title="Dateien nach Bereich">
          {areas.map((area) => (
            <SettingRow
              key={area.areaId ?? 'own'}
              words={area.name}
              label={
                <>
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-full bg-foreground/35"
                    style={area.color ? { background: areaColor(area.color) } : undefined}
                  />
                  {area.areaId ? (
                    <Link
                      href={routes.cloudAreaFiles(workspaceId, area.areaId)}
                      className="truncate"
                    >
                      {area.name}
                    </Link>
                  ) : (
                    <span className="truncate">{area.name}</span>
                  )}
                </>
              }
            >
              <SettingValue>
                {pluralize(area.files, 'Datei', 'Dateien')} | {formatFileSize(area.bytes)}
              </SettingValue>
            </SettingRow>
          ))}
        </SettingGroup>
      )}
      <SettingGroup id="nutzung-geteilt" title="Geteilt">
        <SettingRow label="Links nach außen">
          <SettingValue>{totals.links || 'Keine'}</SettingValue>
        </SettingRow>
        <SettingRow label="Freigaben">
          <SettingValue>{totals.shares || 'Keine'}</SettingValue>
        </SettingRow>
      </SettingGroup>
    </>
  );
}
