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
import { CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { IconTile } from '@/components/icon-tile';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
    <section aria-label="Anmelden mit" className="flex flex-col gap-3">
      <CardHeader className="px-0">
        <CardTitle role="heading" aria-level={3} className="text-sm">
          Anmelden mit
        </CardTitle>
      </CardHeader>
      {cloud.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : cloud.isError ? (
        <p className="text-sm text-danger">{cloud.error.message}</p>
      ) : (
        <ItemGroup className="gap-0">
          <Item
            role="listitem"
            size="sm"
            className="flex-nowrap rounded-none border-0 border-b border-border last:border-b-0"
          >
            <ItemMedia className={cn(!account && 'opacity-60')}>
              <IconTile tone="inherit">
                <Icon name="person" size={20} className="text-fg-muted" />
              </IconTile>
            </ItemMedia>
            <ItemContent className="min-w-0 gap-0">
              <ItemTitle className={cn('max-w-full min-w-0', !account && 'text-muted-foreground')}>
                <span className="truncate">{account ? account.name : `Konto auf ${host}`}</span>
              </ItemTitle>
              <ItemDescription className="line-clamp-none truncate">
                {account
                  ? account.email
                    ? `${account.email} | ${host}`
                    : host
                  : 'Nicht angemeldet. Im Browser mit Microsoft, Google oder Passkey.'}
              </ItemDescription>
            </ItemContent>
            {!account && !choosing && (
              <ItemActions>
                <Button
                  variant="outline"
                  isPending={startCloud.isPending}
                  onPress={() => startCloud.mutate(undefined)}
                >
                  {startCloud.isPending && <Spinner data-icon="inline-start" />}
                  Anmelden
                </Button>
              </ItemActions>
            )}
          </Item>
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
        </ItemGroup>
      )}
    </section>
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
    <section aria-label="Anmelden mit" className="flex flex-col gap-3">
      <CardHeader className="px-0">
        <CardTitle role="heading" aria-level={3} className="text-sm">
          Anmelden mit
        </CardTitle>
      </CardHeader>
      {identities.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : identities.isError ? (
        <p className="text-sm text-danger">{identities.error.message}</p>
      ) : (
        <ItemGroup className="gap-0">
          {identities.data.map((identity) => (
            <Item
              key={`${identity.provider}:${identity.email ?? ''}:${identity.createdAt}`}
              role="listitem"
              size="sm"
              className="flex-nowrap rounded-none border-0 border-b border-border last:border-b-0"
            >
              <ItemMedia>
                <IconTile tone="inherit">{providerIcon(identity.provider)}</IconTile>
              </ItemMedia>
              <ItemContent className="min-w-0 gap-0">
                <ItemTitle className="max-w-full min-w-0">
                  <span className="truncate">{PROVIDER_LABELS[identity.provider]}</span>
                </ItemTitle>
                <ItemDescription className="line-clamp-none truncate">
                  {identity.email ?? '–'}
                </ItemDescription>
              </ItemContent>
              {canUnlink && (
                <ItemActions>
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
                </ItemActions>
              )}
            </Item>
          ))}
          {identities.data.length === 0 && (
            <li className="text-body text-fg-subtle">
              {providers.data?.devLogin
                ? 'Entwicklungsmodus: Du bist ohne Anmeldung drin.'
                : 'Noch keine Anmeldung verknüpft.'}
            </li>
          )}
          {linkable.map((provider) => (
            <Item
              key={provider.id}
              role="listitem"
              size="sm"
              className="flex-nowrap rounded-none border-0 border-b border-border last:border-b-0"
            >
              <ItemMedia className="opacity-60">
                <IconTile tone="inherit">{providerIcon(provider.id)}</IconTile>
              </ItemMedia>
              <ItemContent className="min-w-0 gap-0">
                <ItemTitle className="max-w-full min-w-0 text-muted-foreground">
                  <span className="truncate">{PROVIDER_LABELS[provider.id]}</span>
                </ItemTitle>
                <ItemDescription className="line-clamp-none truncate">
                  Nicht verbunden
                </ItemDescription>
              </ItemContent>
              <ItemActions>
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
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
      {unlinking && <UnlinkDialog identity={unlinking} onClose={() => setUnlinking(null)} />}
    </section>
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
    <section aria-label="Passkeys" className="flex flex-col gap-3">
      <CardHeader className="px-0">
        <CardTitle role="heading" aria-level={3} className="flex items-center gap-2 text-sm">
          <PasskeyMark size={16} />
          Passkeys
        </CardTitle>
        <CardDescription>{`Anmelden mit Fingerabdruck, Gesicht oder Geräte-PIN – ohne Passwort und ohne Mail. Ein Passkey gilt nur für dieses Konto und diese ${PRODUCT_COMPOUND}-Adresse.`}</CardDescription>
        {supported && (
          <CardAction>
            <Button
              variant="outline"
              onPress={add}
              isPending={register.isPending}
              className="max-sm:hidden"
            >
              {register.isPending && <Spinner data-icon="inline-start" />}
              Passkey hinzufügen
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {!supported && (
        <Alert variant="warning" className="border-0 bg-transparent p-0">
          <Icon name="warning" />
          <AlertDescription>Dieser Browser unterstützt keine Passkeys.</AlertDescription>
        </Alert>
      )}
      {passkeys.isPending ? (
        <Spinner className="size-5 text-fg-subtle" />
      ) : passkeys.isError ? (
        <p className="text-sm text-danger">{passkeys.error.message}</p>
      ) : passkeys.data.length === 0 ? (
        <Alert>
          <AlertDescription>
            Noch kein Passkey. Mit einem Passkey meldest du dich auf diesem Gerät mit einem Klick
            an.
          </AlertDescription>
        </Alert>
      ) : (
        <ItemGroup className="gap-0">
          {passkeys.data.map((passkey) => (
            <Item
              key={passkey.id}
              role="listitem"
              size="sm"
              className="flex-nowrap rounded-none border-0 border-b border-border last:border-b-0"
            >
              <ItemMedia>
                <IconTile>
                  <PasskeyMark size={20} />
                </IconTile>
              </ItemMedia>
              <ItemContent className="min-w-0 gap-0.5">
                <ItemTitle className="max-w-full min-w-0">
                  <span className="truncate">{passkey.name}</span>
                  {passkey.synced && <Badge variant="info">Synchronisiert</Badge>}
                </ItemTitle>
                <ItemDescription className="line-clamp-none truncate">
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
                </ItemDescription>
              </ItemContent>
              <ItemActions>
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
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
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
    </section>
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
