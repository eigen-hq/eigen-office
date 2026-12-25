import type { CloudArea } from '@slider/shared';
import type { ChoiceOption } from '@/components/choice-group';
import { AreaMark } from '../components/AreaMark';
import { withAreasAbove, withOwnArea } from '../lib/areas';
import { useCloud } from './useCloud';

/**
 * Areas to pick from (`offers`) as a `ChoiceGroup`'s options, by their id: each Unterbereich a
 * level deeper, in its area's sub menu – an area not offered itself is only the way there.
 */
export function useAreaChoices() {
  const areas = withOwnArea(useCloud().home) ?? [];
  return (offers: (area: CloudArea) => boolean): ChoiceOption[] =>
    withAreasAbove(areas, offers).map((area) => ({
      key: area.id,
      label: area.name,
      mark: <AreaMark area={area} />,
      within: area.parentId,
      pickable: offers(area),
    }));
}
