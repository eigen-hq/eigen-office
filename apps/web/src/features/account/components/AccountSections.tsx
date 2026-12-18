import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  passkeyNameSchema,
  PRODUCT_COMPOUND,
  USER_NAME_MAX,
  type LoginIdentity,
  type Passkey,
} from '@slider/shared';
import { isPasskeyCancel, passkeyErrorMessage, passkeysSupported } from '@/lib/passkeys';
import { providerLoginUrl } from '@/features/auth';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import {
  useAuthProviders,
  useCloudStatus,
  useDeletePasskey,
  useIdentities,
  usePasskeys,
  useRegisterPasskey,
  useRenamePasskey,
  useStartCloudSignIn,
  useUnlinkIdentity,
  useUpdateMe,
} from '@/lib/api';
import { Badge, IconTile, ListRow, Notice, RowList, Subsection } from '@/ui';
import { GoogleMark } from '@/components/brand/google-mark';
import { Icon } from '@/components/icon';
import { MicrosoftMark } from '@/components/brand/microsoft-mark';
import { PasskeyMark } from '@/components/brand/passkey-mark';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';

/** Groups of `/konto`'s "Anmeldung" card: connected logins and passkeys. */

// ── Connected logins ────────────────────────────────────────────────────────

const PROVIDER_LABELS: Record<LoginIdentity['provider'], string> = {
  microsoft: 'Microsoft',
  google: 'Google',
  oidc: 'Firmen-Login (SSO)',
  sso: 'Firmen-Login (SSO)',
  email: 'E-Mail-Link',
};

const providerIcon = (provider: LoginIdentity['provider']): ReactNode =>
  provider === 'microsoft' ? (
    <MicrosoftMark size={18} />
  ) : provider === 'google' ? (
    <GoogleMark size={18} />
  ) : provider === 'email' ? (
    <Icon name="send" size={20} className="text-fg-muted" />
  ) : (
    <Icon name="key" size={20} className="text-fg-muted" />
  );

/**
 * Your name as others see it (BER-145: correct your own data). Saved as you type, once typing
 * pauses, and at once on Enter or leaving the field; your comments show the new name too.
 */
export function NameField({ name }: { name: string }) {
  const [draft, setDraft] = useState(name);
  const { mutate, isPending, error } = useUpdateMe();
  const timer = useRef<number | undefined>(undefined);
  const trimmed = draft.trim();
  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    if (trimmed && trimmed !== name) mutate({ name: trimmed });
  }, [trimmed, name, mutate]);
  useEffect(() => {
    timer.current = window.setTimeout(save, 600);
    return () => window.clearTimeout(timer.current);
  }, [save]);
  // Left before typing paused: still saved.
  const flush = useEffectEvent(save);
  useEffect(() => () => flush(), []);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <TextField value={draft} onChange={setDraft} isInvalid={!trimmed || !!error}>
        <Label>Name</Label>
        <InputGroup>
          <InputGroupInput maxLength={USER_NAME_MAX} autoComplete="name" onBlur={save} />
          <InputGroupAddon align="inline-end">
            {isPending ? <Spinner className="text-fg-subtle" /> : undefined}
          </InputGroupAddon>
        </InputGroup>
        <FieldError>
          {!trimmed ? 'Der Name darf nicht leer sein.' : (error?.message ?? null)}
        </FieldError>
      </TextField>
    </form>
  );
}

/**
 * The desktop app has no login of its own (BER-201): its account is the one on its Slider server,
 * signed in in the browser – there with Microsoft, Google or a passkey. „Anmelden“ as
 * in the account menu, to the server signed in to last; „Server ändern“ for a self-hosted one,
 * like Bitwarden. „Abmelden“ stays in the account menu.
 */
export function CloudLoginSection() {
  const cloud = useCloudStatus(true);
  const startCloud = useStartCloudSignIn();
  const startOther = useStartCloudSignIn();
  const [choosing, setChoosing] = useState(false);
  const [typed, setTyped] = useState('');
  const account = cloud.data?.account ?? null;
  const host = cloud.data ? new URL(cloud.data.server).host : '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startOther.mutate(typed, {
      onSuccess: () => {
        setChoosing(false);
        setTyped('');
      },
    });
  };

  return (
    <Subsection title="Anmelden mit">
      {cloud.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : cloud.isError ? (
        <p className="text-sm text-danger">{cloud.error.message}</p>
      ) : (
        <RowList>
          <ListRow
            dimmed={!account}
            leading={
              <IconTile tone="inherit">
                <Icon name="person" size={20} className="text-fg-muted" />
              </IconTile>
            }
            title={account ? account.name : `Konto auf ${host}`}
            subtitle={
              account
                ? account.email
                  ? `${account.email} | ${host}`
                  : host
                : 'Nicht angemeldet. Im Browser mit Microsoft, Google oder Passkey.'
            }
            trailing={
              !account &&
              !choosing && (
                <Button
                  variant="outline"
                  isPending={startCloud.isPending}
                  onPress={() => startCloud.mutate(undefined)}
                >
                  {startCloud.isPending && <Spinner data-icon="inline-start" />}
                  Anmelden
                </Button>
              )
            }
          />
          {startCloud.isError && !choosing && (
            <li>
              <FieldError className="text-xs">{startCloud.error.message}</FieldError>
            </li>
          )}
          {!account &&
            (choosing ? (
              <li>
                <form
                  onSubmit={submit}
                  className="motion-pop flex flex-col gap-3 rounded-panel p-3 glass-control"
                >
                  <TextField
                    value={typed}
                    onChange={setTyped}
                    isDisabled={startOther.isPending}
                    isInvalid={startOther.isError}
                  >
                    <Label>{`Adresse des ${PRODUCT_COMPOUND}-Servers`}</Label>
                    <Input
                      placeholder="office.firma.de"
                      inputMode="url"
                      autoComplete="url"
                      autoFocus
                    />
                    <FieldError>{startOther.isError ? startOther.error.message : null}</FieldError>
                  </TextField>
                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      isPending={startOther.isPending}
                      isDisabled={!typed.trim()}
                      size="lg"
                      className="flex-1"
                    >
                      {startOther.isPending && <Spinner data-icon="inline-start" />}
                      Anmelden
                    </Button>
                    <Button
                      variant="ghost"
                      onPress={() => {
                        setChoosing(false);
                        startOther.reset();
                      }}
                      size="lg"
                    >
                      Abbrechen
                    </Button>
                  </div>
                </form>
              </li>
            ) : (
              <li>
                <Button
                  variant="ghost"
                  onPress={() => {
                    startCloud.reset();
                    setChoosing(true);
                  }}
                >
                  Server ändern
                </Button>
              </li>
            ))}
        </RowList>
      )}
    </Subsection>
  );
}

/** The account's logins, and the providers it can still connect. */
export function LoginsSection() {
  const identities = useIdentities();
  const providers = useAuthProviders();
  const [unlinking, setUnlinking] = useState<LoginIdentity | null>(null);
  // Never the last login: a passkey alone doesn't count (the server checks the same).
  const canUnlink = (identities.data?.length ?? 0) > 1;
  const connected = new Set(identities.data?.map((identity) => identity.provider));
  const linkable =
    providers.data?.providers.filter((provider) => !connected.has(provider.id)) ?? [];

  return (
    <Subsection title="Anmelden mit">
      {identities.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : identities.isError ? (
        <p className="text-sm text-danger">{identities.error.message}</p>
      ) : (
        <RowList>
          {identities.data.map((identity) => (
            <ListRow
              key={`${identity.provider}:${identity.email ?? ''}:${identity.createdAt}`}
              leading={<IconTile tone="inherit">{providerIcon(identity.provider)}</IconTile>}
              title={PROVIDER_LABELS[identity.provider]}
              subtitle={identity.email ?? '–'}
              trailing={
                canUnlink && (
                  <ActionMenu
                    label={`Aktionen für ${PROVIDER_LABELS[identity.provider]}`}
                    actions={[
                      {
                        label: 'Entfernen',
                        icon: 'delete',
                        tone: 'danger',
                        onSelect: () => setUnlinking(identity),
                      },
                    ]}
                  />
                )
              }
            />
          ))}
          {identities.data.length === 0 && (
            <li className="text-body text-fg-subtle">
              {providers.data?.devLogin
                ? 'Entwicklungsmodus: Du bist ohne Anmeldung drin.'
                : 'Noch keine Anmeldung verknüpft.'}
            </li>
          )}
          {linkable.map((provider) => (
            <ListRow
              key={provider.id}
              dimmed
              leading={<IconTile tone="inherit">{providerIcon(provider.id)}</IconTile>}
              title={PROVIDER_LABELS[provider.id]}
              subtitle="Nicht verbunden"
              trailing={
                <Button
                  variant="outline"
                  onPress={() =>
                    window.location.assign(
                      providerLoginUrl(`${provider.loginUrl}?intent=connect`, '/konto'),
                    )
                  }
                >
                  Verbinden
                </Button>
              }
            />
          ))}
        </RowList>
      )}
      {unlinking && <UnlinkDialog identity={unlinking} onClose={() => setUnlinking(null)} />}
    </Subsection>
  );
}

/** „Microsoft entfernen?“ – that login goes, the account at the provider stays. */
export function UnlinkDialog({
  identity,
  onClose,
}: {
  identity: LoginIdentity;
  onClose: () => void;
}) {
  const unlink = useUnlinkIdentity();
  const label = PROVIDER_LABELS[identity.provider];
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`${label} entfernen?`}
      description={`Mit ${identity.email ?? `diesem ${label}-Konto`} meldest du dich dann nicht mehr an. Du kannst es jederzeit wieder verbinden.`}
      confirmLabel="Entfernen"
      pending={unlink.isPending}
      // In the dialog: a toast would sit behind its backdrop.
      error={unlink.error?.message}
      onConfirm={() => unlink.mutate(identity.id, { onSuccess: onClose })}
    />
  );
}

// ── Passkeys ────────────────────────────────────────────────────────────────

export function PasskeysSection({ onNotify }: { onNotify: ShowToast }) {
  const [supported] = useState(passkeysSupported);
  const passkeys = usePasskeys();
  const register = useRegisterPasskey();
  const [renaming, setRenaming] = useState<Passkey | null>(null);
  const [removing, setRemoving] = useState<Passkey | null>(null);

  const add = () =>
    register.mutate(undefined, {
      onError: (error) => {
        if (!isPasskeyCancel(error)) onNotify(passkeyErrorMessage(error), 'danger');
      },
    });

  return (
    <Subsection
      title="Passkeys"
      icon={<PasskeyMark size={16} />}
      description={`Anmelden mit Fingerabdruck, Gesicht oder Geräte-PIN – ohne Passwort und ohne Mail. Ein Passkey gilt nur für dieses Konto und diese ${PRODUCT_COMPOUND}-Adresse.`}
      aside={
        supported ? (
          <Button
            variant="outline"
            onPress={add}
            isPending={register.isPending}
            className="max-sm:hidden"
          >
            {register.isPending && <Spinner data-icon="inline-start" />}
            Passkey hinzufügen
          </Button>
        ) : undefined
      }
    >
      {!supported && (
        <Notice tone="warning" variant="inline">
          Dieser Browser unterstützt keine Passkeys.
        </Notice>
      )}
      {passkeys.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : passkeys.isError ? (
        <p className="text-sm text-danger">{passkeys.error.message}</p>
      ) : passkeys.data.length === 0 ? (
        <Notice tone="neutral" variant="plain">
          Noch kein Passkey. Mit einem Passkey meldest du dich auf diesem Gerät mit einem Klick an.
        </Notice>
      ) : (
        <RowList>
          {passkeys.data.map((passkey) => (
            <ListRow
              key={passkey.id}
              textGap="tight"
              leading={
                <IconTile>
                  <PasskeyMark size={20} />
                </IconTile>
              }
              title={passkey.name}
              badge={passkey.synced && <Badge tone="info">Synchronisiert</Badge>}
              subtitle={
                <>
                  Erstellt{' '}
                  <span title={formatDateTime(passkey.createdAt)}>
                    {formatRelativeTime(passkey.createdAt)}
                  </span>
                  {' | '}
                  {passkey.lastUsedAt ? (
                    <>
                      Zuletzt verwendet{' '}
                      <span title={formatDateTime(passkey.lastUsedAt)}>
                        {formatRelativeTime(passkey.lastUsedAt)}
                      </span>
                    </>
                  ) : (
                    'Noch nie verwendet'
                  )}
                </>
              }
              trailing={
                <ActionMenu
                  label={`Aktionen für „${passkey.name}“`}
                  actions={[
                    { label: 'Umbenennen', icon: 'edit', onSelect: () => setRenaming(passkey) },
                    {
                      label: 'Entfernen',
                      icon: 'delete',
                      tone: 'danger',
                      onSelect: () => setRemoving(passkey),
                    },
                  ]}
                />
              }
            />
          ))}
        </RowList>
      )}
      {supported && (
        <Button
          variant="outline"
          onPress={add}
          isPending={register.isPending}
          size="lg"
          className="w-full sm:hidden"
        >
          {register.isPending && <Spinner data-icon="inline-start" />}
          {!register.isPending && <PasskeyMark size={18} />}
          Passkey hinzufügen
        </Button>
      )}
      {renaming && <RenameDialog passkey={renaming} onClose={() => setRenaming(null)} />}
      {removing && <RemoveDialog passkey={removing} onClose={() => setRemoving(null)} />}
    </Subsection>
  );
}

function RenameDialog({ passkey, onClose }: { passkey: Passkey; onClose: () => void }) {
  const [name, setName] = useState(passkey.name);
  const rename = useRenamePasskey();
  const parsed = passkeyNameSchema.safeParse(name);
  const save = () => {
    if (!parsed.success) return;
    rename.mutate({ id: passkey.id, name: parsed.data }, { onSuccess: onClose });
  };
  return (
    <ConfirmDialog
      onClose={onClose}
      title="Passkey umbenennen"
      description="Ein Name, an dem du das Gerät oder den Passwort-Manager wiedererkennst."
      tone="primary"
      confirmLabel="Speichern"
      confirmDisabled={!parsed.success}
      pending={rename.isPending}
      // In the dialog: a toast would sit behind its backdrop.
      error={rename.error?.message}
      onConfirm={save}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <TextField value={name} onChange={setName} isInvalid={!parsed.success}>
          <Label>Name</Label>
          <Input maxLength={60} autoFocus />
          <FieldError>{parsed.success ? null : 'Der Name darf nicht leer sein.'}</FieldError>
        </TextField>
      </form>
    </ConfirmDialog>
  );
}

function RemoveDialog({ passkey, onClose }: { passkey: Passkey; onClose: () => void }) {
  const remove = useDeletePasskey();
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`„${passkey.name}“ entfernen?`}
      description="Mit diesem Passkey kannst du dich dann nicht mehr anmelden. Lösche ihn danach auch im Passwort-Manager deines Geräts."
      confirmLabel="Entfernen"
      pending={remove.isPending}
      // In the dialog: a toast would sit behind its backdrop.
      error={remove.error?.message}
      onConfirm={() => remove.mutate(passkey.id, { onSuccess: onClose })}
    />
  );
}
