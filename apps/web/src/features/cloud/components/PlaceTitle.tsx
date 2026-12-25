import { useNavigate, useSearchParams } from 'react-router';
import { AllMark, TitleChoice } from '@/components/title-choice';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import {
  ALL_SCOPE,
  DEFAULT_SCOPE,
  OWN_SCOPE,
  SCOPE_PARAM,
  WORKSPACE_SCOPE,
  type ScopeTab,
} from '../lib/scopes';
import { AreaMark } from './AreaMark';
import { MeAvatar } from './todos/TodoList';

/** A place with its avatar, as the side bar's „Gemeinschaft“ shows it; one's own, one's face. */
export function PlaceMark({ scope }: { scope: string }) {
  const ui = useCloud();
  if (scope === OWN_SCOPE) return <MeAvatar />;
  if (scope === ALL_SCOPE) return <AllMark />;
  const area = ui.home?.areas.find((each) =>
    scope === WORKSPACE_SCOPE ? each.root : each.id === scope,
  );
  return area ? <AreaMark area={area} size="md" /> : null;
}

/**
 * An overview's title as „Aufgaben“'s (`TodoTitle`, the user, 2026-12-21): only the place open –
 * a click lists the others. What else the address says stays through a switch – or, with `home`,
 * the overview's address: the note open beside its list is the last place's.
 */
export function PlaceTitle({
  tabs,
  current,
  home,
}: {
  tabs: readonly ScopeTab[];
  current: string;
  home?: string;
}) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const areas = withOwnArea(useCloud().home) ?? [];
  // The tab an area's Unterbereiche lie under: one's own and the workspace's have their own keys.
  const tabOf = new Map(
    areas.map((area) => [
      area.id,
      area.personal ? OWN_SCOPE : area.root ? WORKSPACE_SCOPE : area.id,
    ]),
  );
  const within = (key: string) => {
    const above = areas.find((area) => area.id === key)?.parentId;
    return above ? tabOf.get(above) : null;
  };
  const pick = (key: string) => {
    const next = new URLSearchParams(home ? undefined : params);
    if (key === DEFAULT_SCOPE) next.delete(SCOPE_PARAM);
    else next.set(SCOPE_PARAM, key);
    if (home) void navigate({ pathname: home, search: next.toString() });
    else setParams(next);
  };
  return (
    <TitleChoice
      label="Bereich"
      groupLabel="Bereiche"
      options={tabs.map((each) => ({
        key: each.key,
        label: each.label,
        hint: each.hint,
        mark: <PlaceMark scope={each.key} />,
        within: within(each.key),
      }))}
      current={current}
      onPick={pick}
    />
  );
}
