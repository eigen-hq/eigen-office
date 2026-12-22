import { formatFileSize, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useCloudOverview } from '@/lib/api';
import { FieldError } from '@/components/ui/field';
import { Link } from '@/components/ui/link';
import { Progress } from '@/components/ui/progress';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';

/**
 * The workspace's files in numbers, and what they take per area. Only admins see them; everyone
 * else the ways there.
 */
export function CloudUsage({ workspaceId, admin }: { workspaceId: string; admin: boolean }) {
  return admin ? <Evaluation workspaceId={workspaceId} /> : <Ways workspaceId={workspaceId} />;
}

function Ways({ workspaceId }: { workspaceId: string }) {
  return (
    <SettingGroup id="dateien" title="Dateien">
      <SettingRow label="Auswertung">
        <SettingValue>Nur für Admins</SettingValue>
      </SettingRow>
      <SettingRow label="Dateien">
        <SettingValue>
          <Link href={routes.cloud(workspaceId)}>Öffnen</Link>
        </SettingValue>
      </SettingRow>
      <SettingRow label="Bereiche">
        <SettingValue>
          <Link href={routes.cloudAreas(workspaceId)}>Öffnen</Link>
        </SettingValue>
      </SettingRow>
    </SettingGroup>
  );
}

function Evaluation({ workspaceId }: { workspaceId: string }) {
  const overview = useCloudOverview(workspaceId);
  if (overview.isError)
    return (
      <SettingGroup id="dateien" title="Dateien">
        <FieldError className="px-2">{overview.error.message}</FieldError>
      </SettingGroup>
    );
  // The rows stand from the start, their numbers come into them.
  const totals = overview.data?.totals;
  const byArea = overview.data?.byArea ?? [];
  const largest = Math.max(1, ...byArea.map((area) => area.bytes));
  return (
    <>
      <SettingGroup id="dateien" title="Dateien">
        <SettingRow label="Anzahl">
          {totals && (
            <SettingValue>
              <Link href={routes.cloud(workspaceId)}>
                {`${pluralize(totals.files, 'Datei', 'Dateien')} in ${pluralize(totals.folders, 'Ordner', 'Ordnern')}`}
              </Link>
            </SettingValue>
          )}
        </SettingRow>
        <SettingRow label="Speicher">
          {totals && <SettingValue>{formatFileSize(totals.bytes)}</SettingValue>}
        </SettingRow>
        <SettingRow label="Davon ältere Fassungen">
          {totals && <SettingValue>{formatFileSize(totals.versionBytes)}</SettingValue>}
        </SettingRow>
        <SettingRow label="Im Papierkorb">
          {totals && (
            <SettingValue>
              {pluralize(totals.trashCount, 'Eintrag', 'Einträge')} |{' '}
              {formatFileSize(totals.trashBytes)}
            </SettingValue>
          )}
        </SettingRow>
        <SettingRow label="Links nach außen">
          {totals && <SettingValue>{totals.links}</SettingValue>}
        </SettingRow>
        <SettingRow label="Freigaben">
          {totals && <SettingValue>{totals.shares}</SettingValue>}
        </SettingRow>
      </SettingGroup>
      {byArea.length > 0 && (
        <SettingGroup id="bereiche" title="Bereiche">
          {byArea.map((area) => (
            <SettingRow
              key={area.areaId ?? 'own'}
              label={<span className="truncate">{area.name}</span>}
            >
              <SettingValue>
                {pluralize(area.files, 'Datei', 'Dateien')} | {formatFileSize(area.bytes)}
              </SettingValue>
              {/* What it takes beside the largest one – where the row has room for it. */}
              <Progress
                aria-label={area.name}
                value={(area.bytes / largest) * 100}
                className="w-24 max-sm:hidden"
              />
            </SettingRow>
          ))}
        </SettingGroup>
      )}
    </>
  );
}
