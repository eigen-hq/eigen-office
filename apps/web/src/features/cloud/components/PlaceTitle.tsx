import { useNavigate, useSearchParams } from 'react-router';
import { FunnelIcon } from '@phosphor-icons/react';
import { ChoiceGroup } from '@/components/choice-group';
import { FilterReset } from '@/components/filter-reset';
import { PageAction } from '@/components/page-action';
import { useBarMenu } from '@/lib/path-end';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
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
import { t } from '@/lib/i18n';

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

interface PlaceChoice {
  tabs: readonly ScopeTab[];
  current: string;
  /**
   * The overview's address: a switch leads there. Without it, what else the address says stays.
   */
  home?: string;
}

/** The places as a menu's choice, the open one kept in the address (`?von=`). */
function usePlaceChoice({ tabs, current, home }: PlaceChoice) {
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
  const options = tabs.map((each) => ({
    key: each.key,
    label: each.label,
    hint: each.hint,
    mark: <PlaceMark scope={each.key} />,
    within: within(each.key),
  }));
  return { options, current, onPick: pick };
}

/**
 * An overview's title as „Aufgaben“'s (`TodoTitle`, the user, 2026-12-21): only the place open –
 * a click lists the others.
 */
export function PlaceTitle(choice: PlaceChoice) {
  return (
    <TitleChoice label={t('Bereich')} groupLabel={t('Bereiche')} {...usePlaceChoice(choice)} />
  );
}

/**
 * The same choice as a list's filter, beside its order („Notizen“; the user, 2026-12-26): on a place
 * its icon is filled, as every „Filter“ – which one, its tooltip says.
 */
export function PlaceFilter(choice: PlaceChoice) {
  const { options, current, onPick } = usePlaceChoice(choice);
  const barMenu = useBarMenu();
  const picked =
    current === ALL_SCOPE ? undefined : options.find((each) => each.key === current)?.label;
  return (
    <DropdownMenuTrigger>
      <PageAction
        icon={<FunnelIcon weight={picked ? 'fill' : 'regular'} />}
        label={picked ? t('Filter: {{picked}}', { picked }) : t('Nach Bereich filtern')}
        word={t('Filter')}
        className="shrink-0"
      />
      <DropdownMenu placement="bottom end" className="w-auto" {...barMenu}>
        <ChoiceGroup label={t('Bereiche')} options={options} current={current} onPick={onPick} />
        {picked && <FilterReset onReset={() => onPick(ALL_SCOPE)} />}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
