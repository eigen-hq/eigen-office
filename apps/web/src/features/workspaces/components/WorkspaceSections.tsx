import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  emailDomain,
  isCompanyDomain,
  WORKSPACE_LOGO_MAX_BYTES,
  WORKSPACE_LOGO_TYPES,
  workspaceNameSchema,
  type Workspace,
} from '@slider/shared';
import { coversFrame, drawCrop, loadPicture, type Crop } from '@/lib/image-crop';
import { routes } from '@/lib/routes';
import {
  useDeleteWorkspace,
  useMembers,
  useRemoveMember,
  useRenameWorkspace,
  useSetWorkspaceDomain,
  useWorkspaceLogo,
} from '@/lib/api';
import { CropPanel } from '@/components/crop-panel';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { canRenameWorkspace, isLastAdmin, ROLE_HINTS, ROLE_LABELS } from '../lib/roles';
import { WorkspaceMark } from './WorkspaceMark';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';
import { FileTrigger } from '@/components/ui/file-trigger';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  FieldError,
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardAction,
} from '@/components/ui/card';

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

/**
 * Company workspace (BER-148): everyone with an address at the admin's domain finds it and
 * joins as member. Admins only; mail provider domains can't be opened, only closed again.
 */
export function DomainSection({
  workspace,
  email,
  enabled,
  onNotify,
}: {
  workspace: Workspace;
  email: string;
  /** Joining by domain is on for the instance (`SIGNUP` is not `invite`). */
  enabled: boolean;
  onNotify: ShowToast;
}) {
  const switchId = useId();
  const setDomain = useSetWorkspaceDomain(workspace.id);
  const own = emailDomain(email);
  const domain = workspace.joinDomain ?? own;
  if (!enabled || workspace.role !== 'admin') return null;
  if (!workspace.joinDomain && !isCompanyDomain(own)) return null;

  return (
    <Card role="region" aria-label="Beitritt per Domain" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Beitritt per Domain
        </CardTitle>
        <CardDescription>
          Wer sich mit einer Adresse eurer Firma anmeldet, sieht den Workspace und kann ohne
          Einladung beitreten.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <Field orientation="horizontal" data-disabled={setDomain.isPending}>
          <Icon name="personAdd" size={20} className="shrink-0 text-muted-foreground" />
          <FieldContent>
            <FieldLabel htmlFor={switchId}>{`Alle mit @${domain} können beitreten`}</FieldLabel>
            <FieldDescription id={`${switchId}-description`}>
              Sie treten als Mitglied bei. Rollen änderst du danach unter Mitglieder.
            </FieldDescription>
          </FieldContent>
          <Switch
            id={switchId}
            isSelected={workspace.joinDomain !== null}
            onChange={(enabled) =>
              setDomain.mutate(enabled, { onError: (error) => onNotify(error.message, 'danger') })
            }
            isDisabled={setDomain.isPending}
            aria-describedby={`${switchId}-description`}
          />
        </Field>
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

/**
 * Leaving. The last admin hands the workspace to another member first – picked right in the
 * dialog, they become admin in the same step. Alone in it, only deleting is left.
 */
export function LeaveSection({ workspace, userId }: { workspace: Workspace; userId: string }) {
  const [confirming, setConfirming] = useState(false);
  const leave = useRemoveMember(workspace.id);
  const members = useMembers(workspace.id);
  const navigate = useNavigate();
  const list = members.data ?? [];
  // Viewers (guests) take the workspace over only when nobody else is left (the API too).
  const rest = list.filter((member) => member.userId !== userId);
  const nonViewers = rest.filter((member) => member.role !== 'viewer');
  const others = nonViewers.length > 0 ? nonViewers : rest;
  const mustHandOver = isLastAdmin(
    workspace.role,
    list.filter((member) => member.role === 'admin').length,
  );
  const [picked, setPicked] = useState<string | null>(null);
  const successor = others.find((member) => member.userId === picked) ?? others[0];
  // No one to hand over to: really alone.
  const noSuccessor = mustHandOver && members.isSuccess && others.length === 0;
  const descriptionId = useId();

  return (
    <Card role="region" aria-label="Workspace verlassen" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Workspace verlassen
        </CardTitle>
        <CardDescription>
          {/* The id ties the reason to the disabled button. */}
          <span id={descriptionId}>
            {noSuccessor
              ? 'Du bist allein in diesem Workspace. Lade jemanden ein und übergib ihn, oder lösche ihn.'
              : mustHandOver
                ? 'Du verlierst den Zugriff auf die Dateien, Bereiche und Chats dieses Workspace. Als einziger Admin übergibst du ihn beim Verlassen an ein anderes Mitglied.'
                : 'Du verlierst den Zugriff auf die Dateien, Bereiche und Chats dieses Workspace. Was du in Bereiche gelegt und geschrieben hast, bleibt hier; deine Postfächer und eigenen To-dos hier gehen.'}
          </span>
        </CardDescription>
        <CardAction>
          <Button
            variant="outline"
            isDisabled={noSuccessor || (mustHandOver && !members.isSuccess)}
            aria-describedby={noSuccessor ? descriptionId : undefined}
            onPress={() => setConfirming(true)}
            size="lg"
          >
            <Icon name="logout" data-icon="inline-start" />
            Verlassen
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <ConfirmDialog
          open={confirming}
          onClose={() => {
            setConfirming(false);
            leave.reset();
          }}
          title={`„${workspace.name}“ verlassen?`}
          description={
            mustHandOver && successor
              ? `${successor.name} wird Admin. Zurück kommst du nur mit einer neuen Einladung.`
              : 'Zurück kommst du nur mit einer neuen Einladung.'
          }
          confirmLabel={mustHandOver ? 'Übergeben & verlassen' : 'Verlassen'}
          pending={leave.isPending}
          // In the dialog: a toast would sit behind its backdrop.
          error={leave.error?.message}
          onConfirm={() =>
            leave.mutate(
              { userId, successor: mustHandOver ? successor?.userId : undefined },
              { onSuccess: () => void navigate(routes.home(), { replace: true }) },
            )
          }
        >
          {mustHandOver && successor && (
            <label className="flex flex-col gap-1.5 text-body text-fg-muted">
              Neuer Admin
              <Select
                aria-label="Neuer Admin"
                value={successor.userId}
                onChange={(key) => setPicked(String(key))}
              >
                <SelectTrigger size="lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {others.map((member) => (
                      <SelectItem key={member.userId} id={member.userId}>
                        {`${member.name} | ${ROLE_LABELS[member.role]}`}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </label>
          )}
        </ConfirmDialog>
      </CardContent>
    </Card>
  );
}

/** Deleting, admins only. */
export function DeleteSection({ workspace }: { workspace: Workspace }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const remove = useDeleteWorkspace(workspace.id);
  const navigate = useNavigate();
  const close = () => {
    setConfirming(false);
    setTyped('');
    remove.reset();
  };

  return (
    <Card role="region" aria-label="Workspace löschen" className="scroll-mt-4 ring-destructive/30">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="text-destructive">
          Workspace löschen
        </CardTitle>
        <CardDescription>
          Löscht den Workspace mit allen Dateien, Bereichen, Chats, Aufnahmen und Einladungen. Das
          lässt sich nicht rückgängig machen.
        </CardDescription>
        <CardAction>
          <Button variant="destructive" onPress={() => setConfirming(true)} size="lg">
            <Icon name="delete" data-icon="inline-start" />
            Löschen
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <ConfirmDialog
          open={confirming}
          onClose={close}
          title={`„${workspace.name}“ endgültig löschen?`}
          description={
            <>
              Alle Dateien, Chats und Mitgliedschaften gehen verloren. Tippe zur Bestätigung den
              Namen des Workspace ein.
            </>
          }
          confirmLabel="Endgültig löschen"
          confirmIcon="delete"
          confirmDisabled={typed.trim() !== workspace.name}
          pending={remove.isPending}
          // In the dialog: a toast would sit behind its backdrop.
          error={remove.error?.message}
          onConfirm={() =>
            remove.mutate(undefined, {
              onSuccess: () => void navigate(routes.home(), { replace: true }),
            })
          }
        >
          {confirming && (
            <Input
              aria-label="Name des Workspace"
              placeholder={workspace.name}
              value={typed}
              autoFocus
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </ConfirmDialog>
      </CardContent>
    </Card>
  );
}
