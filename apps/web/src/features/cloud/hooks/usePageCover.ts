import type { CloudPageCard } from '@slider/shared';
import { useCoverActions } from '@/components/cover-actions';
import { useSetPageCover } from '@/lib/api';
import { useCloud } from './useCloud';

/** „Bild“ in a page's menus, for who may write it – as an area's (`useAreaSettings`). */
export function usePageCover(
  pageId: string | null,
  card: Pick<CloudPageCard, 'cover' | 'canEdit'> | undefined,
) {
  const ui = useCloud();
  const setCover = useSetPageCover(ui.workspace.id);
  const cover = useCoverActions(!!card?.cover, (choice) => {
    if (!pageId) return;
    setCover.mutate(
      {
        id: pageId,
        file: choice && 'file' in choice ? choice.file : null,
        ...(choice && 'preset' in choice && { preset: choice.preset }),
      },
      { onError: (error) => ui.notify(error.message, 'danger') },
    );
  });
  return { ...cover, actions: card?.canEdit ? cover.actions : [] };
}
