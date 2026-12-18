import { useState } from 'react';
import type {
  CreatedWorkspaceInvite,
  InviteRole,
  Workspace,
  WorkspaceInvite,
} from '@slider/shared';
import { formatDateTime, isEmailAddress } from '@/lib/format';
import { useCreateWorkspaceInvite, useRevokeWorkspaceInvite, useWorkspaceInvites } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Icon } from '@/components/icon';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  formatExpiry,
  INVITE_ROLES,
  INVITE_STATE_LABELS,
  ROLE_LABELS,
  sortInvites,
} from '../lib/roles';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { IconTile } from '@/components/icon-tile';
import { LoadingState } from '@/components/loading-state';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertAction } from '@/components/ui/alert';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';
import { cn } from '@/lib/utils';

const ROLE_OPTIONS = INVITE_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

/** The first row of the members card: invite by e-mail or create a link, one role for both. */
export function InviteForm({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const create = useCreateWorkspaceInvite(workspace.id);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [emailTouched, setEmailTouched] = useState(false);
  const [created, setCreated] = useState<CreatedWorkspaceInvite | null>(null);
  const emailValid = isEmailAddress(email);
  // One mutation for both actions: a second `mutate` while the first runs would drop the first
  // one's callbacks (TanStack keeps only the latest), and with them its toast or one-time link.
  // So both buttons wait until it is done.
  const busy = create.isPending;
  const pendingKind = busy ? (create.variables.email ? 'email' : 'link') : null;

  const inviteByEmail = () => {
    if (busy) return;
    setEmailTouched(true);
    if (!emailValid) return;
    const address = email.trim();
    create.mutate(
      { email: address, role },
      {
        onSuccess: (result) => {
          setEmail('');
          setEmailTouched(false);
          if (result.emailSent) {
            setCreated(null);
            onNotify(`Einladung an ${address} verschickt`);
          } else {
            setCreated(result);
          }
        },
        onError: (error) => onNotify(error.message, 'danger'),
      },
    );
  };

  const createLink = () =>
    !busy &&
    create.mutate(
      { role },
      {
        onSuccess: setCreated,
        onError: (error) => onNotify(error.message, 'danger'),
      },
    );

  return (
    <div className="flex flex-col gap-3">
      <form
        noValidate
        className="flex flex-wrap items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          inviteByEmail();
        }}
      >
        <TextField
          aria-label="E-Mail-Adresse"
          value={email}
          onChange={setEmail}
          isInvalid={emailTouched && !emailValid ? true : undefined}
          className="min-w-[200px] flex-1"
        >
          <InputGroup>
            <InputGroupAddon>
              <Icon name="at" size={16} />
            </InputGroupAddon>
            <InputGroupInput type="email" placeholder="name@firma.de" />
          </InputGroup>
          <FieldError>
            {emailTouched && !emailValid ? 'Gib eine gültige E-Mail-Adresse ein.' : null}
          </FieldError>
        </TextField>
        <Select
          aria-label="Rolle der eingeladenen Person"
          className="h-10 w-[120px] [&>select]:h-10"
          value={role}
          onChange={(key) => setRole(key as InviteRole)}
        >
          <SelectTrigger size="lg">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {ROLE_OPTIONS.map((option) => (
                <SelectItem key={option.value} id={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button type="submit" size="lg" isDisabled={busy} isPending={pendingKind === 'email'}>
          {pendingKind === 'email' ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Icon name="send" data-icon="inline-start" />
          )}
          Einladen
        </Button>
        <Button
          variant="outline"
          size="lg"
          title="Einladungslink für alle, die ihn bekommen (7 Tage gültig)"
          isDisabled={busy}
          isPending={pendingKind === 'link'}
          onPress={createLink}
        >
          {pendingKind === 'link' ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Icon name="link" data-icon="inline-start" />
          )}
          Link
        </Button>
      </form>

      {created && <CreatedInvite created={created} onDismiss={() => setCreated(null)} />}
    </div>
  );
}

/** Open and past invitations; admins revoke open ones. */
export function InviteList({ workspace, onNotify }: { workspace: Workspace; onNotify: ShowToast }) {
  const invites = useWorkspaceInvites(workspace.id);

  if (invites.data?.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-xs text-fg-subtle">Einladungen</h3>
      {invites.isPending ? (
        <LoadingState padding="sm" />
      ) : invites.isLoadingError ? (
        <FieldError>{invites.error.message}</FieldError>
      ) : (
        <ItemGroup>
          {sortInvites(invites.data).map((invite) => (
            <InviteRow
              key={invite.id}
              workspaceId={workspace.id}
              invite={invite}
              onNotify={onNotify}
            />
          ))}
        </ItemGroup>
      )}
    </div>
  );
}

const COPY_LABELS = {
  idle: 'Link kopieren',
  copied: 'Kopiert',
  failed: 'Nicht kopiert',
} as const;

/** The plain link – shown only right after creating it. */
function CreatedInvite({
  created,
  onDismiss,
}: {
  created: CreatedWorkspaceInvite;
  onDismiss: () => void;
}) {
  const { state, copy } = useCopyToClipboard();
  const { invite } = created;
  return (
    <Alert variant="info">
      <Icon name="checkCircle" />
      <AlertDescription>
        {invite.email
          ? `Einladung für ${invite.email} erstellt. Die E-Mail konnte nicht verschickt werden – schick den Link selbst.`
          : `Einladungslink als ${ROLE_LABELS[invite.role]} erstellt.`}{' '}
        <span className="text-fg-muted">Er wird nur jetzt angezeigt.</span>
      </AlertDescription>
      <div className="col-span-full mt-2">
        <>
          <div className="flex gap-2">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupAddon>
                <Icon name="link" size={16} />
              </InputGroupAddon>
              <InputGroupInput
                aria-label="Einladungslink"
                readOnly
                value={created.url}
                onFocus={(event) => event.currentTarget.select()}
              />
            </InputGroup>
            <Button
              size="lg"
              // The label is hidden on phones; the button keeps its name.
              aria-label={COPY_LABELS[state]}
              onPress={() => void copy(created.url)}
            >
              <Icon name="contentCopy" data-icon="inline-start" />
              <span className="max-sm:hidden">{COPY_LABELS[state]}</span>
            </Button>
          </div>
          <p role="status" className="sr-only">
            {state === 'copied'
              ? 'Link kopiert'
              : state === 'failed'
                ? 'Kopieren fehlgeschlagen'
                : ''}
          </p>
        </>
      </div>
      <AlertAction>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Schließen"
          title="Schließen"
          onPress={onDismiss}
        >
          <Icon name="close" />
        </Button>
      </AlertAction>
    </Alert>
  );
}

function InviteRow({
  workspaceId,
  invite,
  onNotify,
}: {
  workspaceId: string;
  invite: WorkspaceInvite;
  onNotify: ShowToast;
}) {
  // One mutation per row: a shared one only calls back for its latest `mutate` and tracks only
  // its latest variables, so a second revoke would hide the first one's spinner and error.
  const revoke = useRevokeWorkspaceInvite(workspaceId);
  const [confirming, setConfirming] = useState(false);
  const closeConfirm = () => {
    setConfirming(false);
    revoke.reset();
  };
  const onRevoke = () =>
    revoke.mutate(invite.id, {
      onSuccess: () => {
        onNotify('Einladung zurückgezogen');
        setConfirming(false);
      },
    });
  const open = invite.state === 'valid';
  // Names the target, so every row's button says which invite it revokes.
  const revokeLabel = invite.email
    ? `Einladung an ${invite.email} zurückziehen`
    : `Einladungslink (${ROLE_LABELS[invite.role]}) zurückziehen`;
  const detail = [
    invite.createdBy ? `von ${invite.createdBy.name}` : null,
    open ? formatExpiry(invite.expiresAt) : null,
    !invite.email && invite.useCount > 0 ? `${invite.useCount}× verwendet` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  return (
    <Item role="listitem" size="sm" className="flex-nowrap">
      <ItemMedia>
        <IconTile size={32}>
          <Icon name={invite.email ? 'at' : 'link'} size={16} />
        </IconTile>
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle
          className={cn(
            'max-w-full min-w-0 text-body font-normal',
            !open && 'text-muted-foreground',
          )}
        >
          <span className="truncate">{invite.email ?? 'Einladungslink'}</span>
          <Badge variant="secondary">{ROLE_LABELS[invite.role]}</Badge>
        </ItemTitle>
        <ItemDescription
          className="line-clamp-none truncate"
          title={`Erstellt ${formatDateTime(invite.createdAt)}`}
        >
          {detail}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Badge variant={open ? 'info' : invite.state === 'used' ? 'success' : 'secondary'}>
          {INVITE_STATE_LABELS[invite.state]}
        </Badge>
      </ItemActions>
      <ItemActions className="w-8 shrink-0 justify-end">
        {open && (
          <>
            <Button
              size="icon"
              aria-label={revokeLabel}
              onPress={() => setConfirming(true)}
              variant="ghost"
              title={revokeLabel}
            >
              <Icon name="delete" />
            </Button>
            {confirming && (
              <ConfirmDialog
                onClose={closeConfirm}
                title={
                  invite.email
                    ? `Einladung an ${invite.email} zurückziehen?`
                    : 'Einladungslink zurückziehen?'
                }
                description={
                  invite.email
                    ? 'Der Link in der Einladungs-Mail funktioniert danach nicht mehr. Der Platz wird wieder frei.'
                    : 'Der Link funktioniert danach für niemanden mehr, auch nicht für alle, die ihn schon bekommen haben.'
                }
                confirmLabel="Zurückziehen"
                pending={revoke.isPending}
                // In the dialog: a toast would sit behind its backdrop.
                error={revoke.error?.message}
                onConfirm={onRevoke}
              />
            )}
          </>
        )}
      </ItemActions>
    </Item>
  );
}
