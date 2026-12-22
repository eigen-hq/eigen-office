import { useId } from 'react';
import { useSetShowExtensions } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useShowExtensions } from '../hooks/useShowExtensions';
import { useStoredChoice } from '../hooks/useStoredChoice';
import { CLOUD_SORTS, SORT_LABELS } from '../lib/kinds';
import { Switch } from '@/components/ui/switch';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { type ShowToast } from '@/lib/toast';

const SORT_OPTIONS = CLOUD_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));

/**
 * „Dateien“ in „Einstellungen“: the order the files open in (the same choice as over every list,
 * kept in this browser) and whether their names show the ending (the account's). Rows or tiles and
 * the side bar are every page's („Darstellung“).
 */
export function FilesPreferences({ onNotify }: { onNotify: ShowToast }) {
  const switchId = useId();
  const [sort, setSort] = useStoredChoice('slider.cloud.sort', CLOUD_SORTS, 'name');
  const extensions = useShowExtensions();
  const setExtensions = useSetShowExtensions();
  const sortId = useId();
  return (
    <SettingGroup id="dateien" title="Dateien">
      <SettingRow label="Sortieren nach" labelId={sortId}>
        <Select
          aria-labelledby={sortId}
          value={sort}
          onChange={(key) => setSort(key as typeof sort)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} id={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingRow>
      <SettingRow label="Dateiendungen zeigen" controlId={switchId}>
        {/* What it does to a name, as it is set. */}
        <SettingValue>{extensions ? 'Bericht.pdf' : 'Bericht'}</SettingValue>
        <Switch
          id={switchId}
          isSelected={extensions}
          onChange={(shown) =>
            setExtensions.mutate(shown, {
              onError: () => onNotify('Einstellung konnte nicht gespeichert werden.', 'danger'),
            })
          }
        />
      </SettingRow>
    </SettingGroup>
  );
}
