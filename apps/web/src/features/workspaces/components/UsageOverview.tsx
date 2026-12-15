import type { WorkspaceUsageDetails } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { Legend, Section } from '@/ui';
import { storageParts } from '../lib/usage';
import { UsageTile } from './UsageSection';

/**
 * "Nutzung" of one workspace (BER-151): people, presentations and storage – plain numbers,
 * nothing limits them.
 */
export function UsageOverview({
  details,
  scope = 'all',
}: {
  details: WorkspaceUsageDetails;
  /** `slider`: only what Slider takes – its presentations and their storage. */
  scope?: 'all' | 'slider';
}) {
  const { usage } = details;
  if (scope === 'slider') return <SliderUsage details={details} />;
  return (
    <Section title="Nutzung">
      <div className="flex flex-col gap-3 sm:flex-row">
        <UsageTile label="Personen" value={String(usage.members)} />
        <UsageTile label="Präsentationen" value={String(usage.decks)} />
      </div>
      <StorageMeter parts={storageParts(details.storage)} bytes={usage.storageBytes} />
    </Section>
  );
}

/** Slider's part: its presentations and what they take – Cloud's files left out. */
function SliderUsage({ details }: { details: WorkspaceUsageDetails }) {
  const parts = storageParts(details.storage).filter((part) => part.key !== 'files');
  return (
    <Section title="Präsentationen" description="Was Slider von diesem Workspace braucht.">
      <div className="flex flex-col gap-3 sm:flex-row">
        <UsageTile label="Präsentationen" value={String(details.usage.decks)} />
      </div>
      <StorageMeter parts={parts} bytes={parts.reduce((sum, part) => sum + part.amount, 0)} />
    </Section>
  );
}

/** "1,2 GB": one bar split by kind of file, with a legend. */
function StorageMeter({
  parts: all,
  bytes,
}: {
  parts: ReturnType<typeof storageParts>;
  bytes: number;
}) {
  const parts = all.filter((part) => part.amount > 0);
  return (
    <div className="flex flex-col gap-3 rounded-panel bg-surface-1 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-body text-fg-muted">Speicher</span>
        <span className="text-sm text-fg tabular-nums">{formatFileSize(bytes)}</span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-hover">
        {parts.map((part) => (
          <div key={part.key} className={part.color} style={{ flexGrow: part.amount }} />
        ))}
      </div>
      {parts.length === 0 ? (
        <p className="text-xs text-fg-subtle">Noch nichts gespeichert.</p>
      ) : (
        <Legend label="Speicher nach Art" size="sm" items={parts} />
      )}
    </div>
  );
}
