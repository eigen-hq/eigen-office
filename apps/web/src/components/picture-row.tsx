import { useId, type ReactNode } from 'react';
import { SettingRow } from '@/components/setting-rows';
import { PictureGroup, PictureGroupItem } from '@/components/ui/picture-group';

interface PictureOption<T extends string> {
  value: T;
  label: string;
  picture: ReactNode;
}

/** One setting (`SettingRow`) whose choices are pictures: its name in the first of their three rows. */
export function PictureRow<T extends string>({
  label,
  words,
  options,
  value,
  onChange,
}: {
  label: string;
  /** What else it is searched by. */
  words: string;
  options: readonly PictureOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <SettingRow
      label={label}
      labelId={id}
      words={[label, words, ...options.map((option) => option.label)].join(' ')}
    >
      <PictureGroup aria-labelledby={id} value={value} onChange={(next) => onChange(next as T)}>
        {options.map((option) => (
          <PictureGroupItem key={option.value} value={option.value} picture={option.picture}>
            {option.label}
          </PictureGroupItem>
        ))}
      </PictureGroup>
    </SettingRow>
  );
}
