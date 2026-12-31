import { useRef, useState, type ReactNode } from 'react';
import { ImageIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import type { MenuAction } from '@/components/action-menu';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { CropPanel } from '@/components/crop-panel';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useAgentPictureChange } from '@/lib/api';
import { drawCrop, loadPicture } from '@/lib/image-crop';
import { useOwnPictures } from '@/lib/people-pictures';
import type { ShowToast } from '@/lib/toast';
import { AgentAvatar } from '../components/AgentAvatar';
import { t } from '@/lib/i18n';

/** Width and height the cut picture is sent at: as large as the server keeps it (`SIDE`, user-pictures.ts). */
const PICTURE_SIDE = 1024;

/**
 * An agent's own picture in place of the one drawn by its id, for its owner: picked from one's
 * files, cut to its square in the side panel as one's own (`CropPanel`) – or deleted, asked first.
 * Show `parts` where it stays while the panel takes the place of the one it was picked in.
 */
export function useAgentPicture(
  workspaceId: string,
  notify: ShowToast,
): {
  /** Opens the file picker for this agent. */
  choose: (agentId: string) => void;
  remove: (agentId: string) => void;
  /** „Bild“ for its menu. */
  actionsFor: (agentId: string) => MenuAction[];
  parts: ReactNode;
} {
  const change = useAgentPictureChange();
  const own = useOwnPictures();
  const input = useRef<HTMLInputElement>(null);
  const picking = useRef<string | null>(null);
  const [cutting, setCutting] = useState<{ agentId: string; image: HTMLImageElement } | null>(null);
  // Each row of a list has its menu: the panel is there from the first asking on – before it opens,
  // else it takes the profile it was asked from for one that came after it, and closes.
  const [panelIn, setPanelIn] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const refused = (error: unknown) =>
    notify(
      error instanceof Error && error.message ? error.message : t('Das ging nicht.'),
      'danger',
    );

  const choose = (agentId: string) => {
    picking.current = agentId;
    setPanelIn(true);
    input.current?.click();
  };
  const remove = setDeleting;
  const picked = async (file: File | undefined) => {
    const agentId = picking.current;
    if (!file || !agentId) return;
    try {
      setCutting({ agentId, image: await loadPicture(file) });
    } catch (error) {
      refused(error);
    }
  };

  return {
    choose,
    remove,
    actionsFor: (agentId) => [
      {
        label: t('Bild'),
        icon: <ImageIcon />,
        onSelect: () => undefined,
        submenu: [
          {
            label: t('Aus Dateien …'),
            icon: <UploadSimpleIcon />,
            onSelect: () => choose(agentId),
          },
          ...(own[agentId]
            ? [
                {
                  label: t('Bild löschen'),
                  icon: <TrashIcon />,
                  tone: 'danger' as const,
                  onSelect: () => remove(agentId),
                },
              ]
            : []),
        ],
      },
    ],
    parts: (
      <>
        <FileTrigger ref={input} accept={['image/*']} onFiles={([file]) => void picked(file)} />
        {panelIn && (
          <CropPanel
            title={t('Bild zuschneiden')}
            image={cutting?.image ?? null}
            cover
            preview={(picture) =>
              cutting &&
              (['lg', 'default', 'sm'] as const).map((size) => (
                <AgentAvatar key={size} id={cutting.agentId} size={size} workspaceId={workspaceId}>
                  {picture}
                </AgentAvatar>
              ))
            }
            onApply={(crop) => {
              if (!cutting) return;
              const { agentId, image } = cutting;
              setCutting(null);
              // `mutateAsync`: cut and left for another page at once, a refusal is still said.
              drawCrop(image, crop, PICTURE_SIDE, 'image/jpeg')
                .then((picture) => change.mutateAsync({ agentId, picture }))
                .catch(refused)
                .finally(() => URL.revokeObjectURL(image.src));
            }}
            onClose={() => {
              if (cutting) URL.revokeObjectURL(cutting.image.src);
              setCutting(null);
            }}
          />
        )}
        {deleting && (
          <ConfirmDialog
            onClose={() => setDeleting(null)}
            title={t('Bild löschen?')}
            description={t('Der Agent zeigt dann wieder das Bild, das er von Anfang an hatte.')}
            confirmLabel={t('Löschen')}
            confirmIcon={TrashIcon}
            onConfirm={() => {
              change.mutateAsync({ agentId: deleting, picture: null }).catch(refused);
              setDeleting(null);
            }}
          />
        )}
      </>
    ),
  };
}
