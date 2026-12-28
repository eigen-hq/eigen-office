import { useRef, useState } from 'react';
import {
  WORKSPACE_LOGO_MAX_BYTES,
  WORKSPACE_LOGO_TYPES,
  workspaceNameSchema,
  type Workspace,
} from '@slider/shared';
import { generatedLandscape } from '@slider/shared/avatars';
import { coversFrame, drawCrop, loadPicture, type Crop } from '@/lib/image-crop';
import { useRenameWorkspace, useWorkspaceLogo } from '@/lib/api';
import { CropPanel } from '@/components/crop-panel';
import { canRenameWorkspace, roleHint, ROLE_LABELS } from '../lib/roles';
import { WorkspaceMark } from './WorkspaceMark';
import { FileTrigger } from '@/components/ui/file-trigger';
import { type ShowToast } from '@/lib/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { SettingHero } from '@/components/settings';
import { SettingTextField } from '@/components/setting-text-field';
import { CropIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** A picked picture past this is refused before it is read (the cut logo itself: 1 MB). */
const LOGO_PICK_MAX_BYTES = 20 * 1024 * 1024;
/** Width and height the cut logo is sent at, at most – the largest mark is 64 px. */
const LOGO_SIDE = 512;

/**
 * Which workspace this is, at the panel's top: logo, name – typed right there –, one's role in it.
 * The logo: PNG, JPEG or WebP, cut to a square in the side panel right after it is picked
 * (`CropPanel`) – „Zuschneiden“ cuts the one there again.
 */
export function WorkspaceHero({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const { mutateAsync: rename } = useRenameWorkspace(workspace.id);
  const editable = canRenameWorkspace(workspace.role);
  const input = useRef<HTMLInputElement>(null);
  const logo = useWorkspaceLogo(workspace.id);
  const [cutting, setCutting] = useState<HTMLImageElement | null>(null);
  const [deleting, setDeleting] = useState(false);
  // JPEG stays JPEG where nothing of it is left see-through; anything else becomes PNG.
  const jpeg = useRef(false);
  // `mutateAsync`: cut and left for another page at once, a refusal is still said.
  const save = (file: File | null) =>
    void logo.mutateAsync(file).catch((error: Error) => onNotify(error.message, 'danger'));
  const fail = (error: unknown) =>
    onNotify(error instanceof Error ? error.message : t('Das ging nicht.'), 'danger');
  const cut = async (source: Blob) => {
    try {
      const image = await loadPicture(source);
      jpeg.current = source.type === 'image/jpeg';
      setCutting(image);
    } catch (error) {
      fail(error);
    }
  };
  const stopCutting = () => {
    if (cutting) URL.revokeObjectURL(cutting.src);
    setCutting(null);
  };
  const apply = async (image: HTMLImageElement, crop: Crop) => {
    setCutting(null);
    try {
      const covered = coversFrame(image.naturalWidth, image.naturalHeight, crop);
      const type = jpeg.current && covered ? 'image/jpeg' : 'image/png';
      const blob = await drawCrop(image, crop, LOGO_SIDE, type);
      if (blob.size > WORKSPACE_LOGO_MAX_BYTES)
        return onNotify(t('Das Logo ist zu groß (maximal 1 MB).'), 'danger');
      save(new File([blob], type === 'image/jpeg' ? 'logo.jpg' : 'logo.png', { type }));
    } catch (error) {
      fail(error);
    } finally {
      URL.revokeObjectURL(image.src);
    }
  };

  /** „Zuschneiden“: the logo there is, cut anew. */
  const cutAgain = () => {
    if (!workspace.logoUrl) return;
    fetch(workspace.logoUrl)
      .then((response) => {
        if (!response.ok) throw new Error(t('Das Logo ließ sich nicht laden.'));
        return response.blob();
      })
      .then(cut, fail);
  };

  // As `WorkspaceMark`: the logo, else the picture that goes with the name.
  const src = workspace.logoUrl || generatedLandscape(workspace.name);
  const hero = {
    words: t('Logo Bild Name Deine Rolle {{name}} {{roleLabels}}', {
      name: workspace.name,
      roleLabels: ROLE_LABELS[workspace.role],
    }),
    src,
    line: (
      <span title={roleHint(workspace.role)}>
        {t('Du bist {{roleLabels}}', { roleLabels: ROLE_LABELS[workspace.role] })}
      </span>
    ),
  };
  if (!editable)
    return <SettingHero {...hero} name={<span className="truncate">{workspace.name}</span>} />;
  return (
    <>
      <SettingHero
        {...hero}
        change={{
          label: t('Logo ändern'),
          // While cutting a press beside the panel takes the crop: not both at once.
          busy: logo.isPending || cutting !== null,
          actions: [
            {
              label: t('Aus Dateien …'),
              icon: <UploadSimpleIcon />,
              onSelect: () => input.current?.click(),
            },
            ...(workspace.logoUrl
              ? [
                  { label: t('Logo zuschneiden'), icon: <CropIcon />, onSelect: cutAgain },
                  {
                    label: t('Logo löschen'),
                    icon: <TrashIcon />,
                    tone: 'danger' as const,
                    onSelect: () => setDeleting(true),
                  },
                ]
              : []),
          ],
        }}
        name={
          <SettingTextField
            key={workspace.id}
            title
            label={t('Name des Workspace')}
            saved={workspace.name}
            maxLength={80}
            check={(name) =>
              workspaceNameSchema.safeParse(name).success
                ? null
                : t('Der Name darf nicht leer sein.')
            }
            onSave={rename}
          />
        }
      />
      <FileTrigger
        ref={input}
        accept={WORKSPACE_LOGO_TYPES}
        onFiles={([file]) => {
          if (!file) return;
          if (file.size > LOGO_PICK_MAX_BYTES)
            return onNotify(t('Das Bild ist zu groß (maximal 20 MB).'), 'danger');
          void cut(file);
        }}
      />
      <CropPanel
        title={t('Logo zuschneiden')}
        image={cutting}
        preview={(picture) => (
          <>
            <WorkspaceMark name={workspace.name} size="lg">
              {picture}
            </WorkspaceMark>
            <WorkspaceMark name={workspace.name} size="default">
              {picture}
            </WorkspaceMark>
            <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
              <WorkspaceMark name={workspace.name}>{picture}</WorkspaceMark>
              <span className="truncate">{workspace.name}</span>
            </span>
          </>
        )}
        onApply={(crop) => cutting && void apply(cutting, crop)}
        onClose={stopCutting}
      />
      {deleting && (
        <ConfirmDialog
          title={t('Logo löschen?')}
          description={t('Der Workspace zeigt dann wieder das Bild, das zu seinem Namen gehört.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            save(null);
            setDeleting(false);
          }}
        />
      )}
    </>
  );
}
