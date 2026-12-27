import { useId, type ReactNode } from 'react';
import { useSettingHit } from '@/components/settings';
import { FieldTitle } from '@/components/ui/field';
import { PictureGroup, PictureGroupItem } from '@/components/ui/picture-group';
import { PAGE_ROW_INSET, rowHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';

interface PictureOption<T extends string> {
  value: T;
  label: string;
  picture: ReactNode;
}

/**
 * One setting whose choices are pictures, over the panel's whole width: its name in a row, the
 * pictures two rows high, their names in the last.
 */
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
  if (!useSettingHit([label, words, ...options.map((option) => option.label)].join(' ')))
    return null;
  return (
    <div data-setting-row="" className={cn('flex flex-col gap-1', PAGE_ROW_INSET)}>
      <FieldTitle id={id} className={cn('font-normal', rowHeightClass)}>
        {label}
      </FieldTitle>
      <PictureGroup
        aria-labelledby={id}
        value={value}
        onChange={(next) => onChange(next as T)}
        className="gap-3"
      >
        {options.map((option) => (
          <PictureGroupItem
            key={option.value}
            value={option.value}
            picture={option.picture}
            className="w-auto min-w-0 flex-1"
          >
            {option.label}
          </PictureGroupItem>
        ))}
      </PictureGroup>
    </div>
  );
}
