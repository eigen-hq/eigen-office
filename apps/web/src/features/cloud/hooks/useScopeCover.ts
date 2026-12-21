import { DEFAULT_COVER } from '@/features/sender';
import { areaCover, withOwnArea } from '../lib/areas';
import { ALL_SCOPE, OWN_SCOPE, WORKSPACE_SCOPE } from '../lib/scopes';
import { useCloud } from './useCloud';

/**
 * The picture over an overview's head („Aufgaben“, „Notizen“, „Agenten“) by the place open in it: the area's
 * as on its own page (the workspace's and one's own too), changed only there; „Alle“ none (the
 * user, 2026-12-21).
 */
export function useScopeCover(current: string) {
  const { home } = useCloud();
  if (current === ALL_SCOPE) return null;
  const area =
    current === OWN_SCOPE
      ? home?.ownArea
      : home?.areas.find((each) => (current === WORKSPACE_SCOPE ? each.root : each.id === current));
  return (area && areaCover(area, withOwnArea(home) ?? [])) ?? DEFAULT_COVER;
}
