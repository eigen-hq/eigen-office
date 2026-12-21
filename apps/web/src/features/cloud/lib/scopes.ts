import { useSearchParams } from 'react-router';
import type { CloudArea } from '@slider/shared';

/** Which of the overview's tabs is open (`?von=`): none given, all one reaches („Alle“). */
export const SCOPE_PARAM = 'von';
export const ALL_SCOPE = 'alle';
export const OWN_SCOPE = 'meine';
export const WORKSPACE_SCOPE = 'workspace';
/** Where „Dateien“, „Agenten“ and „Aufgaben“ land: all one reaches. */
export const DEFAULT_SCOPE = ALL_SCOPE;

export interface ScopeTab {
  key: string;
  label: string;
  hint?: string;
}

/** The open tab of „Agenten“ or „Aufgaben“: „alle“, „meine“, „workspace“ or an area's id. */
export function useScope() {
  const [params] = useSearchParams();
  return params.get(SCOPE_PARAM) ?? DEFAULT_SCOPE;
}

/**
 * The project open in an area's „Aufgaben“ (`?projekt=`): none – or one not of that area – its
 * „Standard“. Kept through a switch of the overview's tabs; an area without it falls back.
 */
const PROJECT_PARAM = 'projekt';

/** On „Alle“, a place's „Standard“ as `?projekt=`: `standard:` and the place's tab key. */
const STANDARD_PREFIX = 'standard:';
export const standardKeyOf = (tab: string) => `${STANDARD_PREFIX}${tab}`;
/** In a place, every one of its projects at once (`?projekt=alle`; the user, 2026-12-21). */
export const ALL_PROJECTS = 'alle';
export const standardTabOf = (key: string | null) =>
  key?.startsWith(STANDARD_PREFIX) ? key.slice(STANDARD_PREFIX.length) : null;

export function useProjectParam() {
  const [params, setParams] = useSearchParams();
  const set = (projectId: string | null) =>
    setParams(
      (now) => {
        const after = new URLSearchParams(now);
        if (projectId) after.set(PROJECT_PARAM, projectId);
        else after.delete(PROJECT_PARAM);
        return after;
      },
      { replace: true },
    );
  return [params.get(PROJECT_PARAM), set] as const;
}

/** „Mir zugeteilt“ on „Aufgaben“ (`?zugeteilt`): on or off, for every tab – as Post's „Ungelesen“. */
const ASSIGNED_PARAM = 'zugeteilt';
export function useAssignedOnly() {
  const [params, setParams] = useSearchParams();
  const on = params.has(ASSIGNED_PARAM);
  const set = (next: boolean) =>
    setParams(
      (now) => {
        const after = new URLSearchParams(now);
        if (next) after.set(ASSIGNED_PARAM, '');
        else after.delete(ASSIGNED_PARAM);
        return after;
      },
      { replace: true },
    );
  return [on, set] as const;
}

/**
 * The milestone filter on „Aufgaben“ (`?meilenstein=`): a milestone's id, `ohne` those without
 * one, none every one. One not of the place open counts as none – as `?projekt=`.
 */
const MILESTONE_PARAM = 'meilenstein';
export const NO_MILESTONE = 'ohne';
export function useMilestoneParam() {
  const [params, setParams] = useSearchParams();
  const set = (next: string | null) =>
    setParams(
      (now) => {
        const after = new URLSearchParams(now);
        if (next) after.set(MILESTONE_PARAM, next);
        else after.delete(MILESTONE_PARAM);
        return after;
      },
      { replace: true },
    );
  return [params.get(MILESTONE_PARAM), set] as const;
}

/**
 * The overview's tabs: „Alle“, „Meine“, the workspace's (by its name), then every area one sees –
 * as „Post“ shows every mailbox. An area gone falls back to „Alle“.
 */
export function scopeTabs(
  areas: readonly CloudArea[],
  scope: string,
  hints: { own: string; workspace: string },
  /** The workspace's name: its tab's label. */
  workspaceName: string,
  /** One's own area's name: its tab's label (`CloudUi.ownFiles`). */
  ownName: string,
) {
  const tabs: ScopeTab[] = [
    { key: ALL_SCOPE, label: 'Alle' },
    // One's own area, by its name – renamed, renamed here too (the user, 2026-12-21).
    { key: OWN_SCOPE, label: ownName, hint: hints.own },
    { key: WORKSPACE_SCOPE, label: workspaceName, hint: hints.workspace },
    ...areas.filter((area) => !area.root).map((area) => ({ key: area.id, label: area.name })),
  ];
  const current = tabs.some((tab) => tab.key === scope) ? scope : DEFAULT_SCOPE;
  return { tabs, current };
}
