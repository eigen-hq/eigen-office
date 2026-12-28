import type { ReactNode } from 'react';
import type { Workspace } from '@slider/shared';
import { areaColor } from '@/lib/accent';
import { formatFileSize, pluralize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { useCloudOverview } from '@/lib/api';
import { PanelFact, PanelNote, PanelRow } from '@/components/panel';
import { Link } from '@/components/ui/link';
import { SettingGroup, SettingValue, useSettingHit } from '@/components/settings';
import { cn } from '@/lib/utils';
import { PAGE_ROW_INSET, rowHeightClass } from '@/lib/page-row';
import { GlobeIcon, UsersIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * „Speicher“: what the workspace takes, and for admins what of it is what – one bar in its parts –,
 * which area's files are the largest, and what is open to others, said even when nothing is.
 */
export function CloudUsage({ workspace }: { workspace: Workspace }) {
  if (workspace.role === 'admin') return <Evaluation workspaceId={workspace.id} />;
  return (
    <SettingGroup id="nutzung" title={t('Speicher')}>
      <Used bytes={workspace.usage.storageBytes} />
    </SettingGroup>
  );
}

/** What is taken in all; without `bytes` its number is still on its way. */
function Used({ bytes }: { bytes?: number }) {
  if (!useSettingHit(t('Speicher Belegt'))) return null;
  return (
    <div data-setting-row="">
      <PanelFact label={t('Belegt')}>{bytes !== undefined && formatFileSize(bytes)}</PanelFact>
    </div>
  );
}

/** One part of it: its mark, its name, at the edge all numbers share its number. */
function Part({
  words,
  mark,
  value,
  children = words,
}: {
  /** Its name in words, for the search. */
  words: string;
  mark: ReactNode;
  value: ReactNode;
  children?: ReactNode;
}) {
  if (!useSettingHit(words)) return null;
  return (
    <div data-setting-row="">
      <PanelRow mark={mark} more={<SettingValue>{value}</SettingValue>}>
        {children}
      </PanelRow>
    </div>
  );
}

/** The bar's parts, the largest darkest. */
const SHADES = ['bg-foreground', 'bg-foreground/60', 'bg-foreground/35', 'bg-foreground/15'];

function Evaluation({ workspaceId }: { workspaceId: string }) {
  const overview = useCloudOverview(workspaceId);
  if (overview.isError) return <PanelNote>{overview.error.message}</PanelNote>;
  // The row stands from the start, its number comes into it.
  if (!overview.data) return <Used />;
  const { storage, totals, byArea } = overview.data;
  const parts = [
    { name: t('Dateien'), bytes: storage.fileBytes },
    { name: t('Mails'), bytes: storage.mailBytes },
    { name: t('Anhänge'), bytes: storage.attachmentBytes },
    { name: t('Papierkorb'), bytes: storage.trashBytes },
  ]
    .filter((part) => part.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  const areas = byArea.filter((area) => area.files > 0).sort((a, b) => b.bytes - a.bytes);
  return (
    <>
      <SettingGroup id="nutzung" title={t('Speicher')}>
        <Used bytes={storage.usedBytes} />
        {parts.length > 0 && (
          <div
            aria-hidden
            className={cn('flex items-center gap-0.5', rowHeightClass, PAGE_ROW_INSET)}
          >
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
          <Part
            key={part.name}
            words={part.name}
            mark={<span aria-hidden className={cn('size-2 rounded-full', SHADES[index])} />}
            value={formatFileSize(part.bytes)}
          />
        ))}
      </SettingGroup>
      {areas.length > 0 && (
        <SettingGroup id="nutzung-bereiche" title={t('Dateien nach Bereich')}>
          {areas.map((area) => (
            <Part
              key={area.areaId ?? 'own'}
              words={area.name}
              mark={
                <span
                  aria-hidden
                  className="size-2 rounded-full bg-foreground/35"
                  style={area.color ? { background: areaColor(area.color) } : undefined}
                />
              }
              value={`${pluralize(area.files, t('Datei'), t('Dateien'))} | ${formatFileSize(area.bytes)}`}
            >
              {area.areaId ? (
                <Link href={routes.cloudArea(workspaceId, area.areaId)}>{area.name}</Link>
              ) : (
                area.name
              )}
            </Part>
          ))}
        </SettingGroup>
      )}
      <SettingGroup id="nutzung-geteilt" title={t('Geteilt')}>
        <Part
          words={t('Links nach außen')}
          mark={<GlobeIcon className="size-5 text-muted-foreground" />}
          value={totals.links || t('Keine')}
        />
        <Part
          words={t('Freigaben')}
          mark={<UsersIcon className="size-5 text-muted-foreground" />}
          value={totals.shares || t('Keine')}
        />
      </SettingGroup>
    </>
  );
}
