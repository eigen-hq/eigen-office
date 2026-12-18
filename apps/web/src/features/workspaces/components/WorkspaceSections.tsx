import { useRef, useState } from 'react';
import {
  WORKSPACE_LOGO_MAX_BYTES,
  WORKSPACE_LOGO_TYPES,
  workspaceNameSchema,
  type Workspace,
} from '@slider/shared';
import { coversFrame, drawCrop, loadPicture, type Crop } from '@/lib/image-crop';
import { useRenameWorkspace, useWorkspaceLogo } from '@/lib/api';
import { CropPanel } from '@/components/crop-panel';
import { canRenameWorkspace, ROLE_HINTS, ROLE_LABELS } from '../lib/roles';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';
import { FileTrigger } from '@/components/ui/file-trigger';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

export function GeneralSection({
  workspace,
  onNotify,
}: {
  workspace: Workspace;
  onNotify: ShowToast;
}) {
  const [name, setName] = useState(workspace.name);
  const rename = useRenameWorkspace(workspace.id);
  const editable = canRenameWorkspace(workspace.role);
  const parsed = workspaceNameSchema.safeParse(name);
  const changed = parsed.success && parsed.data !== workspace.name;

  return (
    <Card role="region" aria-label="Allgemein" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Allgemein
        </CardTitle>
        <CardDescription>
          {editable
            ? 'Name und Logo sehen alle Mitglieder.'
            : 'Nur Admins können Name und Logo ändern.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <LogoRow workspace={workspace} editable={editable} onNotify={onNotify} />
        <form
          noValidate
          className="flex flex-col gap-2 sm:flex-row sm:items-start"
          onSubmit={(event) => {
            event.preventDefault();
            if (!changed) return;
            rename.mutate(parsed.data, { onError: (error) => onNotify(error.message, 'danger') });
          }}
        >
          <TextField
            value={name}
            isReadOnly={!editable}
            onChange={setName}
            isInvalid={!parsed.success}
            className="min-w-0 flex-1"
          >
            <Label>Name</Label>
            <Input maxLength={80} />
            <FieldError>{parsed.success ? null : 'Der Name darf nicht leer sein.'}</FieldError>
          </TextField>
          {editable && (
            <Button
              type="submit"
              size="lg"
              isDisabled={!changed}
              isPending={rename.isPending}
              className="sm:mt-[22px]"
            >
              {rename.isPending && <Spinner data-icon="inline-start" />}
              Speichern
            </Button>
          )}
        </form>
        <p className="flex items-center gap-2 text-xs text-fg-subtle">
          <Badge variant="secondary">{ROLE_LABELS[workspace.role]}</Badge>
          {ROLE_HINTS[workspace.role]}
        </p>
      </CardContent>
    </Card>
  );
}

/** A picked picture past this is refused before it is read (the cut logo itself: 1 MB). */
const LOGO_PICK_MAX_BYTES = 20 * 1024 * 1024;
/** Width and height the cut logo is sent at, at most – the largest mark is 64 px. */
const LOGO_SIDE = 512;

/**
 * Logo: PNG, JPEG or WebP, cut to a square in the side panel right after it is picked
 * (`CropPanel`) – „Zuschneiden“ cuts the one there again. Shown square in the header and the
 * switcher.
 */
function LogoRow({
  workspace,
  editable,
  onNotify,
}: {
  workspace: Workspace;
  editable: boolean;
  onNotify: ShowToast;
}) {
  const uploadRef = useRef<HTMLButtonElement>(null);
  const logo = useWorkspaceLogo(workspace.id);
  const [cutting, setCutting] = useState<HTMLImageElement | null>(null);
  // JPEG stays JPEG where nothing of it is left see-through; anything else becomes PNG.
  const jpeg = useRef(false);
  const save = (file: File | null) =>
    logo.mutate(file, { onError: (error) => onNotify(error.message, 'danger') });
  const fail = (error: unknown) =>
    onNotify(error instanceof Error ? error.message : 'Das ging nicht.', 'danger');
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
        return onNotify('Das Logo ist zu groß (maximal 1 MB).', 'danger');
      save(new File([blob], type === 'image/jpeg' ? 'logo.jpg' : 'logo.png', { type }));
    } catch (error) {
      fail(error);
    } finally {
      URL.revokeObjectURL(image.src);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={64} />
      {editable ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <FileTrigger
              accept={WORKSPACE_LOGO_TYPES}
              onFiles={([file]) => {
                if (!file) return;
                if (file.size > LOGO_PICK_MAX_BYTES)
                  return onNotify('Das Bild ist zu groß (maximal 20 MB).', 'danger');
                void cut(file);
              }}
            >
              <Button
                ref={uploadRef}
                variant="outline"
                isPending={logo.isPending && logo.variables !== null}
                size="lg"
              >
                {logo.isPending && logo.variables !== null ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Icon name="upload" data-icon="inline-start" />
                )}
                {workspace.logoUrl ? 'Logo ersetzen' : 'Logo hochladen'}
              </Button>
            </FileTrigger>
            {workspace.logoUrl && (
              <Button
                variant="ghost"
                isDisabled={logo.isPending}
                onPress={() => {
                  const url = workspace.logoUrl;
                  if (!url) return;
                  fetch(url)
                    .then((response) => {
                      if (!response.ok) throw new Error('Das Logo ließ sich nicht laden.');
                      return response.blob();
                    })
                    .then(cut, fail);
                }}
                size="lg"
              >
                <Icon name="crop" data-icon="inline-start" />
                Zuschneiden
              </Button>
            )}
            {workspace.logoUrl && (
              <Button
                variant="ghost"
                isPending={logo.isPending && logo.variables === null}
                onPress={() => save(null)}
                size="lg"
              >
                {logo.isPending && logo.variables === null && <Spinner data-icon="inline-start" />}
                Entfernen
              </Button>
            )}
          </div>
          <p className="text-xs text-fg-subtle">
            PNG, JPEG oder WebP. Den Ausschnitt wählst du danach.
          </p>
          {cutting && (
            <CropPanel
              title="Logo zuschneiden"
              image={cutting}
              returnFocusTo={uploadRef}
              preview={(picture) => (
                <>
                  <WorkspaceMark name={workspace.name} size={64}>
                    {picture}
                  </WorkspaceMark>
                  <WorkspaceMark name={workspace.name} size={32}>
                    {picture}
                  </WorkspaceMark>
                  <span className="flex min-w-0 items-center gap-2 text-sm text-fg">
                    <WorkspaceMark name={workspace.name}>{picture}</WorkspaceMark>
                    <span className="truncate">{workspace.name}</span>
                  </span>
                </>
              )}
              onApply={(crop) => void apply(cutting, crop)}
              onClose={stopCutting}
            />
          )}
        </div>
      ) : (
        <p className="text-body text-fg-subtle">
          {workspace.logoUrl ? 'Logo des Workspace' : 'Noch kein Logo'}
        </p>
      )}
    </div>
  );
}
