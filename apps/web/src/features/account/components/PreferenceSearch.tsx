import { ColumnSearch } from '@/features/cloud';

/** The search over „Einstellungen“, a row over them (the user, 2026-12-22); its hits: `SettingSearch`. */
export function PreferenceSearch({
  query,
  onQuery,
}: {
  query: string;
  onQuery: (query: string) => void;
}) {
  return (
    <ColumnSearch
      value={query}
      onChange={onQuery}
      label="Einstellungen durchsuchen"
      placeholder="Einstellungen durchsuchen …"
    />
  );
}
