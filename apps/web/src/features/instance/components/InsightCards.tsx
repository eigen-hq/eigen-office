import type { InstanceOverview } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { cn, Legend, Section, type LegendItem } from '@/ui';
import { storageParts } from '@/features/workspaces';
import { formatCount } from '../lib/period';

/** One part of a bar that shows a whole: its amount, and how the legend names it. */
type Part = Omit<LegendItem, 'value'> & {
  amount: number;
  /** Shown in the legend; the plain count when absent. */
  value?: string;
};

/**
 * Part-to-whole as one stacked bar – segments apart by a 2px gap, never outlined – with a legend
 * below that names every part with its value, so nothing hangs on colour or on hovering.
 */
export function PartsBar({ parts, label }: { parts: readonly Part[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  const named = parts.map((part) => ({ ...part, value: part.value ?? formatCount(part.amount) }));
  return (
    <div className="flex flex-col gap-4">
      <div role="img" aria-label={label} className="flex h-2.5 gap-0.5">
        {total === 0 ? (
          <div className="flex-1 rounded-full bg-surface-2" />
        ) : (
          named
            .filter((part) => part.amount > 0)
            .map((part) => (
              <div
                key={part.key}
                title={`${part.label}: ${part.value}`}
                className={cn('min-w-1 rounded-full', part.color)}
                style={{ flexGrow: part.amount, flexBasis: 0 }}
              />
            ))
        )}
      </div>
      <Legend items={named} />
    </div>
  );
}

/** The number a card leads with, and what it counts. */
export function Figure({ value, caption }: { value: string; caption: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className="text-2xl leading-none font-semibold whitespace-nowrap text-fg">{value}</span>
      <span className="text-body text-fg-subtle">{caption}</span>
    </div>
  );
}

/** `app` `slider`: only what Slider keeps – Cloud's files left out. */
export function StorageCard({ overview, app }: { overview: InstanceOverview; app?: 'slider' }) {
  const { storage } = overview;
  const parts = storageParts(storage).filter((part) => !app || part.key !== 'files');
  const total = parts.reduce((sum, part) => sum + part.amount, 0);
  return (
    <Section title="Speicher" density="compact">
      <Figure
        value={formatFileSize(total)}
        caption={
          app ? 'alle Präsentationen und Aufnahmen' : 'alle Präsentationen, Aufnahmen und Dateien'
        }
      />
      <PartsBar label="Speicher nach Art der Datei" parts={parts} />
    </Section>
  );
}

/**
 * When accounts last used Slider – plain white, brighter the more recent (a magnitude, not
 * categories), and grey for those away longer. The colour stays an accent of the chart.
 */
export function ActivityCard({ overview }: { overview: InstanceOverview }) {
  const { total, activeWeek, active, activeQuarter } = overview.users;
  return (
    <Section title="Aktivität" density="compact">
      <Figure
        value={`${formatCount(active)} von ${formatCount(total)}`}
        caption="in den letzten 30 Tagen"
      />
      <PartsBar
        label="Personen nach letzter Nutzung"
        parts={[
          {
            key: 'week',
            label: 'In den letzten 7 Tagen',
            amount: activeWeek,
            color: 'bg-fg',
          },
          {
            key: 'month',
            label: 'Vor 8 bis 30 Tagen',
            amount: active - activeWeek,
            color: 'bg-fg/45',
          },
          {
            key: 'quarter',
            label: 'Vor 31 bis 90 Tagen',
            amount: activeQuarter - active,
            color: 'bg-fg/20',
          },
          {
            key: 'older',
            label: 'Länger nicht',
            amount: total - activeQuarter,
            color: 'bg-surface-4',
          },
        ]}
      />
    </Section>
  );
}

/** What is blocked – counts only. */
export function StatusCard({ overview }: { overview: InstanceOverview }) {
  return (
    <Section title="Sperren" density="compact">
      <Figure value={formatCount(overview.users.blocked)} caption="gesperrte Konten" />
    </Section>
  );
}
