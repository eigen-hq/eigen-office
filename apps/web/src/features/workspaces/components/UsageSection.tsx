import type { Workspace } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/** One tile: big number, label and, where it helps, a line below. */
export function UsageTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-panel bg-surface-1 p-4">
      <span className="text-display leading-none font-semibold text-fg tabular-nums">{value}</span>
      <span className="text-body text-fg-muted">{label}</span>
      {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

/** Settings: members and storage of the workspace. */
export function UsageSection({ workspace }: { workspace: Workspace }) {
  const { usage } = workspace;
  return (
    <Card role="region" aria-label="Nutzung" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Nutzung
        </CardTitle>
        <CardDescription>Wer dabei ist und was der Workspace belegt.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <div className="flex flex-col gap-3 sm:flex-row">
          <UsageTile label="Mitglieder" value={String(usage.members)} />
          <UsageTile label="Speicher" value={formatFileSize(usage.storageBytes)} />
        </div>
      </CardContent>
    </Card>
  );
}
