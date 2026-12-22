import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { CloudAreaColor } from '@slider/shared';
import { useCreateCloudArea } from '@/lib/api';
import { routes } from '@/lib/routes';
import { Composer } from '@/features/sender';
import { useCloud } from '../hooks/useCloud';
import { withOwnArea } from '../lib/areas';
import { freeAreaColor } from '@/components/area-color-picker';

/**
 * „Neuer Bereich“: the field on the page's picture a new area's name is typed into – as „Aufgaben“'s
 * and „Agenten“'s, no colour to pick; Enter makes it at the top and opens it. Under another one it is made from that one's ⋯, where it then stands.
 */
export function NewAreaField() {
  const ui = useCloud();
  // „Neuer Unterbereich“ (an area's menu) or „Neuer Bereich“ (`ui.newArea`): typed here, under it.
  const parentId = ui.areaDraft?.parentId ?? null;
  // One's own too („Mein Bereich“): areas under it are areas as any.
  const parent = parentId ? withOwnArea(ui.home)?.find((area) => area.id === parentId) : undefined;
  const navigate = useNavigate();
  const create = useCreateCloudArea(ui.workspace.id);
  // No colour to pick (the user, 2026-12-21): the one the API still asks for, free and unseen.
  const [color] = useState<CloudAreaColor>(() =>
    freeAreaColor((ui.home?.areas ?? []).map((area) => area.color)),
  );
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
    />
  );
}
