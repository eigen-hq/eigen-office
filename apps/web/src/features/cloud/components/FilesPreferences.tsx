import { useId } from 'react';
import { useSetShowExtensions } from '@/lib/api';
import { useShowExtensions } from '../hooks/useShowExtensions';
import { useStoredChoice } from '../hooks/useStoredChoice';
import { CLOUD_SORTS, SORT_OPTIONS } from '../lib/kinds';
import { Switch } from '@/components/ui/switch';
import { SettingGroup, SettingRow, SettingSelect } from '@/components/settings';
import { showToast } from '@/lib/toast';

/**
 * „Dateien“ in „Einstellungen“: the order the files open in (the same choice as over every list,
 * kept in this browser) and whether their names show the ending (the account's). Rows or tiles and
 * the side bar are every page's („Darstellung“).
 */
export function FilesPreferences() {
  const switchId = useId();
  const [sort, setSort] = useStoredChoice('slider.cloud.sort', CLOUD_SORTS, 'name');
  const extensions = useShowExtensions();
  const setExtensions = useSetShowExtensions();
  return (
    <SettingGroup id="dateien" title="Dateien" named={false} spaced>
      <SettingRow label="Sortieren nach">
        <SettingSelect
          label="Sortieren nach"
          options={SORT_OPTIONS}
          value={sort}
          onChange={setSort}
        />
      </SettingRow>
      <SettingRow
        label="Dateiendungen zeigen"
        controlId={switchId}
        // What it does to a name, as it is set.
        hint={extensions ? 'Dateibeispiel.pdf' : 'Dateibeispiel'}
        hintId={`${switchId}-hint`}
      >
        <Switch
          id={switchId}
          isSelected={extensions}
          aria-describedby={`${switchId}-hint`}
          onChange={(shown) =>
            setExtensions.mutate(shown, {
              onError: () => showToast('Einstellung konnte nicht gespeichert werden.', 'danger'),
            })
          }
        />
      </SettingRow>
    </SettingGroup>
  );
}
