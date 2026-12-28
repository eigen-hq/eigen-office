import { useSearchParams } from 'react-router';
import type { CloudArea } from '@slider/shared';
import { useSearchParam } from '@/hooks/use-search-param';
import { ALL_SCOPE, SCOPE_PARAM, WORKSPACE_SCOPE } from '@/lib/routes';
import { t } from '@/lib/i18n';

export { ALL_SCOPE, SCOPE_PARAM, WORKSPACE_SCOPE };
export const OWN_SCOPE = 'meine';
/** Where „Notizen“ and „Aufgaben“ land: all one reaches – „Dateien“: the workspace's top. */
export const DEFAULT_SCOPE = ALL_SCOPE;

export interface ScopeTab {
  key: string;
  label: string;
  hint?: string;
}

/** The open tab of „Dateien“, „Notizen“, „Aufgaben“: „alle“, „meine“, „workspace“, an area's id. */
export function useScope() {
  const [params] = useSearchParams();
  return params.get(SCOPE_PARAM) ?? DEFAULT_SCOPE;
}

/**
 * The project open in „Aufgaben“ (`?projekt=`): none – or one not of that place – every to-do
 * of the place, with a project or without. Kept through a switch of the overview's tabs.
 */
const PROJECT_PARAM = 'projekt';

/**
 * A to-do in no project (the user, 2026-12-21: a place starts with none – no „Standard“ of its
 * own, an area or one's own).
 */
export const NO_PROJECT = t('Kein Projekt');

export const useProjectParam = () => useSearchParam(PROJECT_PARAM, { replace: true });

/** „Mir zugeteilt“ on „Aufgaben“ (`?zugeteilt`): on or off, for every tab – as Post's „Ungelesen“. */
const ASSIGNED_PARAM = 'zugeteilt';
export function useAssignedOnly() {
  const [value, set] = useSearchParam(ASSIGNED_PARAM, { replace: true });
  return [value !== null, (on: boolean) => set(on ? '' : null)] as const;
}

/**
 * The overview's tabs: „Alle“, one's own and the workspace's (by their names), then every area one
 * sees – as „Post“ shows every mailbox. An area gone falls back to „Alle“.
 */
export function scopeTabs(
  areas: readonly CloudArea[],
  scope: string,
  /** The workspace's name: its tab's label. */
  workspaceName: string,
  /** One's own area's name: its tab's label (`CloudUi.ownFiles`). */
  ownName: string,
) {
  const tabs: ScopeTab[] = [
    { key: ALL_SCOPE, label: t('Alle') },
    // One's own area, by its name – renamed, renamed here too (the user, 2026-12-21).
    { key: OWN_SCOPE, label: ownName, hint: t('Nur du siehst sie') },
    { key: WORKSPACE_SCOPE, label: workspaceName, hint: t('Alle im Workspace sehen sie') },
    // One in „Archiv“ only while it is the one open.
    ...areas
      .filter((area) => !area.root && (!area.archived || area.id === scope))
      .map((area) => ({ key: area.id, label: area.name })),
  ];
  const current = tabs.some((tab) => tab.key === scope) ? scope : DEFAULT_SCOPE;
  return { tabs, current };
}
