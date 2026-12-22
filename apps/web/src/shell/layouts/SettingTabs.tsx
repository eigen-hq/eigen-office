import { useState, type ReactNode } from 'react';
import { ViewSearch } from '@/features/workspaces';
import { SettingSearch } from '@/components/setting-rows';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';
import { SectionTabs } from './SectionTabs';

/**
 * What stands in each panel of settings – the general ones, one's account, the workspace's: rows
 * (`SettingRow`) under tabs to their groups. The search over them is a page's, in the panel's head
 * (the user, 2026-12-22); on a phone, as there, a row of its own.
 */
export function SettingTabs({
  label,
  sections,
  children,
}: {
  /** The search's name: „Einstellungen durchsuchen“. */
  label: string;
  sections: readonly { id: string; title: string; icon: PhosphorIcon }[];
  children: ReactNode;
}) {
  const [query, setQuery] = useState('');
  return (
    <SettingSearch query={query}>
      <ViewSearch label={label} value={query} onChange={setQuery} first className="max-sm:px-2" />
      <SectionTabs sections={sections}>{children}</SectionTabs>
    </SettingSearch>
  );
}
