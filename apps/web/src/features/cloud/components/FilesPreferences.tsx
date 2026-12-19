import { useId } from 'react';
import { useSetShowExtensions } from '@/lib/api';
import { SegmentedControl } from '@/components/segmented-control';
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
import { CLOUD_SORTS, SIDEBAR_KEY, SIDEBAR_STATES, SORT_LABELS } from '../lib/kinds';
import { Switch } from '@/components/ui/switch';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  FieldTitle,
} from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/icon';

const SORT_OPTIONS = CLOUD_SORTS.map((value) => ({ value, label: SORT_LABELS[value] }));
const SIDEBAR_SEGMENTS = [
  { value: 'open', label: 'Ausgeklappt' },
  { value: 'icons', label: 'Eingeklappt' },
] as const;

/**
 * Cloud's part of `/einstellungen`, marked as Cloud's: the side bar and the order the files open in (the
 * same choice as over every list, kept in this browser) and whether their names show the ending (the account's).
 * Rows or tiles is everyone's („Darstellung“, `ViewDefaultChoice`).
 */
export function FilesPreferences({ onNotify }: { onNotify: ShowToast }) {
  const switchId = useId();
  const [sort, setSort] = useStoredChoice('slider.cloud.sort', CLOUD_SORTS, 'name');
  const [sidebar, setSidebar] = useStoredChoice(SIDEBAR_KEY, SIDEBAR_STATES, 'open');
  const extensions = useShowExtensions();
  const setExtensions = useSetShowExtensions();
  const sortId = useId();
  return (
    <Card id="dateien" role="region" aria-label="Dateien" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name="folder" size={20} className="text-muted-foreground" />
          Dateien
        </CardTitle>
        <CardDescription>
          So öffnen sich die Dateien. Seitenleiste und Reihenfolge gelten für diesen Browser, über
          jeder Liste kannst du weiterhin umschalten.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {/* shadcn's fields, a separator between them. */}
        <FieldGroup>
          <Field orientation="responsive">
            <FieldContent>
              <FieldTitle>Seitenleiste</FieldTitle>
              <FieldDescription>Mit Namen oder nur als Symbole</FieldDescription>
            </FieldContent>
            <SegmentedControl
              label="Seitenleiste"
              segments={SIDEBAR_SEGMENTS}
              value={sidebar}
              onChange={setSidebar}
            />
          </Field>
          <FieldSeparator />
          <Field orientation="responsive">
            <FieldContent>
              <FieldTitle id={sortId}>Sortieren nach</FieldTitle>
              <FieldDescription>Die Reihenfolge in jedem Ordner</FieldDescription>
            </FieldContent>
            <Select
              aria-labelledby={sortId}
              value={sort}
              onChange={(key) => setSort(key as typeof sort)}
            >
              <SelectTrigger size="lg">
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
          </Field>
          <FieldSeparator />
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={switchId}>Dateiendungen zeigen</FieldLabel>
              <FieldDescription id={`${switchId}-description`}>
                „Bericht.pdf“ statt „Bericht“, auf allen deinen Geräten
              </FieldDescription>
            </FieldContent>
            <Switch
              id={switchId}
              isSelected={extensions}
              onChange={(shown) =>
                setExtensions.mutate(shown, {
                  onError: () => onNotify('Einstellung konnte nicht gespeichert werden.', 'danger'),
                })
              }
              aria-describedby={`${switchId}-description`}
            />
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
