import type { Workspace } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { routes } from '@/lib/routes';
import { Section, TextLink } from '@/ui';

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

/** Settings: members, presentations and storage of the workspace. */
export function UsageSection({ workspace }: { workspace: Workspace }) {
  const { usage } = workspace;
  return (
    <Section
      title="Nutzung"
      description="Wer dabei ist und was der Workspace belegt."
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <UsageTile label="Mitglieder" value={String(usage.members)} />
        <UsageTile label="Präsentationen" value={String(usage.decks)} />
        <UsageTile label="Speicher" value={formatFileSize(usage.storageBytes)} />
      </div>
      <TextLink
        to={routes.usage(workspace.id)}
        variant="underline"
        size="body"
        className="self-start"
      >
        Speicher nach Art unter „Nutzung“
      </TextLink>
    </Section>
  );
}
