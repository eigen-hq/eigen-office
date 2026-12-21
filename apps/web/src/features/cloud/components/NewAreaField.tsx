import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import type { CloudAreaColor } from '@slider/shared';
import { useCreateCloudArea } from '@/lib/api';
import { routes } from '@/lib/routes';
import { Composer } from '@/features/sender';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { usePopover } from '@/hooks/use-popover';
import { CaretDownIcon } from '@phosphor-icons/react';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import { AREA_COLORS, AreaColorPicker, freeAreaColor } from './AreaColorPicker';
import { AreaDot } from './AreaDot';

/**
 * „Neuer Bereich“: the field on the page's picture a new area's name is typed into – as „Aufgaben“'s
 * and „Agenten“'s. Its colour is picked in front, as a to-do's status there; Enter makes it at the
 * top and opens it. Under another one it is made from that one's ⋯, where it then stands.
 */
export function NewAreaField() {
  const ui = useCloud();
  // „Neuer Unterbereich“ (an area's menu) or „Neuer Bereich“ (`ui.newArea`): typed here, under it.
  const parentId = ui.areaDraft?.parentId ?? null;
  // One's own too („Meine Dateien“): areas under it are areas as any.
  const parent = parentId
    ? withOwnArea(ui.home)?.find((area) => area.id === parentId)
    : undefined;
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  const [color, setColor] = useState<CloudAreaColor>(() =>
    freeAreaColor((ui.home?.areas ?? []).map((area) => area.color)),
  );
  const colorLabel = useId();
  // Its colours in `<body>` (as the side bar's new area): inside the field and the head's
  // layer they turned with the field and took no click.
  const { open, close, wrapperRef, triggerProps, triggerRef, popoverProps } = usePopover({
    hasPopup: 'dialog',
  });
  const colorName = AREA_COLORS.find((each) => each.color === color)?.name ?? 'Eigene';
  return (
    <Composer
      // Anew for each draft: asked for one, the field takes the keys.
      conversationId={`areas:${ui.workspace.id}:${parentId ?? ''}`}
      keepDraft={false}
      rich={false}
      variant="top"
      label={parent ? `Name des Unterbereichs von ${parent.name}` : 'Name des neuen Bereichs'}
      placeholder={parent ? `Neuer Unterbereich von ${parent.name} …` : 'Neuer Bereich …'}
      people={[]}
      maxLength={60}
      focusOnOpen={!!ui.areaDraft}
      // Esc: no new area – the field goes, as it came with „Neuer Bereich“.
      onEscape={ui.endAreaDraft}
      busy={create.isPending}
      onSend={(text) => {
        const name = text.trim().split('\n')[0]?.trim() ?? '';
        if (!name) return Promise.resolve(false);
        return create.mutateAsync({ name, description: '', color, parentId }).then(
          (area) => {
            ui.endAreaDraft();
            void navigate(routes.cloudArea(ui.workspace.id, area.id));
            return true;
          },
          (error: Error) => {
            ui.notify(error.message, 'danger');
            return false;
          },
        );
      }}
      leading={
        // Its wrapper counts as inside: a click on the open trigger closes it, not reopens.
        <div ref={wrapperRef} className="relative flex shrink-0">
          <Button
            variant="ghost"
            {...triggerProps}
            aria-label={`Farbe des neuen Bereichs: ${colorName}`}
            title="Farbe"
          >
            <AreaDot color={color} size="md" />
            <span className="text-muted-foreground">{colorName}</span>
            <CaretDownIcon data-icon="inline-end" />
          </Button>
          {open && (
            <Popover
              {...popoverProps}
              placement="bottom start"
              offset={8}
              aria-labelledby={colorLabel}
              className="w-64 overflow-y-auto"
            >
              <span id={colorLabel} className="text-xs text-muted-foreground">
                Farbe
              </span>
              <AreaColorPicker
                value={color}
                onChange={(next) => next && setColor(next)}
                // Closed on a colour on offer; one's own is mixed first, then taken by its check.
                onDone={() => {
                  close();
                  triggerRef.current?.focus();
                }}
                labelledBy={colorLabel}
              />
            </Popover>
          )}
        </div>
      }
    />
  );
}
