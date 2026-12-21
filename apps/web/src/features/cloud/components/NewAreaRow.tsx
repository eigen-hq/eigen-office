import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCreateCloudArea } from '@/lib/api';
import { routes } from '@/lib/routes';
import { DEFAULT_COVER } from '@/features/sender';
import { Input } from 'react-aria-components';
import { rowMarkClass } from '@/lib/page-row';
import { useCloud } from '../hooks/useCloud';
import { freeAreaColor } from './AreaColorPicker';
import { AreaMark } from './AreaMark';
import { CoverPicture } from './CloudPage';

/**
 * „Neuer Bereich“ / „Neuer Unterbereich“ in the column's list (the user, 2026-12-21): a row where
 * the new area will stand – under its area, never a step in – its name typed right there. Enter or
 * leaving it makes it and opens it; Esc, or nothing typed, and the row goes. No colour to pick.
 * Its row (a `GridListItem`) is the list's; this is what stands in it.
 */
/** `cover`: with its picture – a top area's; an Unterbereich's row is one row high, without. */
export function NewAreaRowContent({ cover = true }: { cover?: boolean }) {
  const ui = useCloud();
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  const parentId = ui.areaDraft?.parentId ?? null;
  const [name, setName] = useState('');
  // The colour the API still asks for: one no area has yet, unseen.
  const [color] = useState(() => freeAreaColor((ui.home?.areas ?? []).map((area) => area.color)));
  const ref = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not make it twice.
  const settled = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const finish = () => {
    settled.current = true;
    ui.endAreaDraft();
  };
  const save = () => {
    if (settled.current) return;
    const trimmed = name.trim();
    if (!trimmed) return finish();
    settled.current = true;
    create.mutate(
      { name: trimmed, description: '', color, parentId },
      {
        onSuccess: (area) => {
          ui.endAreaDraft();
          void navigate(routes.cloudArea(ui.workspace.id, area.id));
        },
        onError: (error) => {
          // Refused: the row stays with what was typed, to try again.
          settled.current = false;
          ui.notify(error.message, 'danger');
        },
      },
    );
  };
  const shown = name.trim() || (parentId ? 'Neuer Unterbereich' : 'Neuer Bereich');
  return (
    <>
      {cover && (
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <CoverPicture cover={DEFAULT_COVER} />
        </span>
      )}
      <span className={rowMarkClass}>
        <AreaMark area={{ name: shown, root: false, parentId }} />
      </span>
      <Input
        ref={ref}
        value={name}
        disabled={create.isPending}
        onChange={(event) => setName(event.target.value)}
        onBlur={save}
        // The list's keys (arrows, typing to find a row) stay out of the field.
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            save();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            finish();
          }
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
        maxLength={60}
        placeholder={parentId ? 'Neuer Unterbereich …' : 'Neuer Bereich …'}
        aria-label={parentId ? 'Name des neuen Unterbereichs' : 'Name des neuen Bereichs'}
        // As the name itself, typed where it will stand – no field around it (the user, 2026-12-21).
        className="min-w-0 flex-1 truncate bg-transparent text-sm leading-8 outline-none placeholder:text-muted-foreground"
      />
    </>
  );
}
