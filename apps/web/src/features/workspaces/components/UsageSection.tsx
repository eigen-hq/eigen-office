import type { Workspace } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Item, ItemContent, ItemDescription } from '@/components/ui/item';

/** One tile: big number, label and, where it helps, a line below. */
function UsageTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Item variant="muted" className="min-w-0 flex-1">
      <ItemContent>
        <span className="text-display leading-none font-semibold tabular-nums">{value}</span>
        <ItemDescription>{label}</ItemDescription>
        {hint && <ItemDescription>{hint}</ItemDescription>}
      </ItemContent>
    </Item>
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
