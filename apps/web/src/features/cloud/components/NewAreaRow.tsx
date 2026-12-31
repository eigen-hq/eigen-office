import { useEffect, useRef, useState } from 'react';
import {
  cloudNameKey,
  freeBrandColor,
  randomCoverBanner,
  type CloudArea,
  type CoverBanner,
} from '@slider/shared';
import { useNavigate } from 'react-router';
import { useCreateCloudArea, useUpdateCloudArea } from '@/lib/api';
import { bannerUrl } from '@/lib/cover-banner';
import { routes } from '@/lib/routes';
import { DEFAULT_COVER } from '@/features/chat';
import { Input } from 'react-aria-components';
import { rowHeightClass, rowMarkClass, twoRowsClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { areaCover, withOwnArea } from '../lib/areas';
import { AreaMark } from './AreaMark';
import { CoverPicture } from './CloudPage';
import { t } from '@/lib/i18n';

/**
 * „Neuer Bereich“ / „Neuer Unterbereich“ in the column's list (the user, 2026-12-21): a row where
 * the new area will stand – under its area, never a step in – its name typed right there. Enter or
 * leaving it makes it and opens it; Esc, or nothing typed, and the row goes. No colour to pick.
 * Its row (a `GridListItem`) is the list's; this is what stands in it.
 */
export function NewAreaRowContent() {
  const ui = useCloud();
  const parentId = ui.areaDraft?.parentId ?? null;
  const [name, setName] = useState('');
  // At the top a random picture, shown from the start as it will have it (the user, 2026-12-22).
  const [banner] = useState(() =>
    randomCoverBanner((withOwnArea(ui.home) ?? []).map((each) => each.cover?.preset)),
  );
  const shown = name.trim() || (parentId ? t('Neuer Unterbereich') : t('Neuer Bereich'));
  return (
    <>
      {/* An Unterbereich's row folds: its picture stands at its full height, only uncovered. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute -z-10',
          parentId ? cn('inset-x-0 top-0 overflow-hidden', twoRowsClass) : 'inset-0',
        )}
      >
        {/* An Unterbereich's: its area's picture, as it will have (`areaCover`). */}
        <CoverPicture
          cover={
            parentId
              ? (areaCover({ cover: null, parentId }, withOwnArea(ui.home) ?? []) ?? DEFAULT_COVER)
              : { url: bannerUrl(banner, 'hell', 'mittag'), preset: banner }
          }
        />
      </span>
      <span className={cn('flex min-w-0 flex-1 items-end gap-3', twoRowsClass)}>
        <span className={cn(rowMarkClass, rowHeightClass)}>
          <AreaMark area={{ name: shown, root: false, parentId }} />
        </span>
        <AreaNameInput onName={setName} {...(!parentId && { cover: banner })} />
      </span>
    </>
  );
}

/**
 * An area's name typed where it stands (the user, 2026-12-21): a new one's (`NewAreaRowContent`)
 * or, with `area`, its own on „Umbenennen“ – the same field in the same row, only that its name
 * can be typed. Enter or leaving saves, Esc lets it be. What was typed stays shown until the list
 * has it, so the row never goes and comes.
 */
export function AreaNameInput({
  area,
  cover,
  onName,
}: {
  area?: CloudArea;
  /** The picture a new one gets. */
  cover?: CoverBanner;
  onName?: (name: string) => void;
}) {
  const ui = useCloud();
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  const update = useUpdateCloudArea(ui.workspace.id);
  const parentId = area ? area.parentId : (ui.areaDraft?.parentId ?? null);
  const [name, setName] = useState(area?.name ?? '');
  // The colour the API still asks for: one no area has yet, unseen.
  const [color] = useState(() => freeBrandColor((ui.home?.areas ?? []).map((each) => each.color)));
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not save twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    if (area) ref.current?.select();
    ref.current?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  const finish = () => {
    settled.current = true;
    if (area) ui.endAreaNaming();
    else ui.endAreaDraft();
  };
  const save = () => {
    if (settled.current) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === area?.name) return finish();
    // Refused here as the server would (`assertFreeName`): the field stays, to try again.
    const taken = [
      ...(ui.home?.areas ?? []),
      ...(ui.home?.closedAreas ?? []),
      ...(ui.home?.ownArea ? [ui.home.ownArea] : []),
    ].find((each) => each.id !== area?.id && cloudNameKey(each.name) === cloudNameKey(trimmed));
    if (taken) {
      ui.notify(t('Den Bereich „{{name}}“ gibt es schon.', { name: taken.name }), 'danger');
      return;
    }
    finish();
    if (area) return update.mutate({ id: area.id, name: trimmed });
    const { id, made } = create({
      name: trimmed,
      description: '',
      color,
      parentId,
      ...(cover && { cover }),
    });
    const start = () => void navigate(routes.cloudAreaStart(ui.workspace.id, id));
    // Its chat, where it opens, comes with the server's answer; without one there are its files.
    // Late, one may be somewhere else by then, and stays there.
    const at = window.location.pathname;
    if (navigator.onLine)
      made.then(
        () => window.location.pathname === at && start(),
        () => {},
      );
    else start();
  };
  const what = area
    ? `„${area.name}“`
    : parentId
      ? t('des neuen Unterbereichs')
      : t('des neuen Bereichs');
  return (
    <Input
      ref={ref}
      // A chat opening late leaves the focus here (`Composer`).
      data-naming
      value={name}
      onChange={(event) => {
        setName(event.target.value);
        onName?.(event.target.value);
      }}
      onBlur={save}
      // The list's keys (arrows, typing to find a row) stay out of the field.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finish();
        }
      }}
      onPointerDown={(event) => event.stopPropagation()}
      maxLength={60}
      placeholder={parentId ? t('Neuer Unterbereich …') : t('Neuer Bereich …')}
      aria-label={area ? t('Name von {{what}}', { what }) : t('Name {{what}}', { what })}
      // As the name itself, typed where it will stand – no field around it (the user, 2026-12-21).
      className="min-w-0 flex-1 truncate bg-transparent text-sm leading-8 outline-none placeholder:text-muted-foreground pointer-coarse:leading-9"
    />
  );
}
