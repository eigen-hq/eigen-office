import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import {
  MAIL_CHECK_STEPS,
  MAIL_OAUTH_LABELS,
  mailboxDefaultLabel,
  mailboxLabels,
  mailProviderOf,
  mailServersToCheck,
  MAX_MAILBOX_LABEL,
  PRODUCT_NAME,
  type CalendarConnection,
  type MailAccount,
  type MailAccountInput,
  type MailCheckFailure,
  type MailCheckStep,
  type MailPrepared,
} from '@slider/shared';
import {
  useAddMailAccount,
  useAddMailboxToCalendars,
  useCalendarConnections,
  useCalendars,
  useDeleteMailAccount,
  useMailAccounts,
  useMailAutoRules,
  useMailPrepared,
  useMailboxCovers,
  useMailSignatures,
  useSyncMailAccount,
  useUpdateMailAccount,
} from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { formatRelativeTime } from '@/lib/format';
import { canCreateDecks } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import type { MailboxCover } from '@slider/shared';
import { useNoMailboxMessage } from '../../hooks/useNoMailboxMessage';
import { useChat } from '../../hooks/useChat';
import { ADD_MAILBOX_HASH } from '../../hooks/useMailView';
import { MailboxHelper } from './MailboxHelper';
import { DEFAULT_COVER } from './MailboxCover';
import { MailboxNameInput } from './MailboxNameInput';
import { MailRules } from './MailRules';
import { ListSplit } from '../ListSplit';
import { SETTINGS_WIDTH } from '../../lib/settings-width';
import { ROW_MENU_CLASS, useRowMenu } from '@/hooks/use-row-menu';
import { pageRowClass, pageRowsClass, rowMarkClass, twoRowsClass } from '@/lib/page-row';
import { routes } from '@/lib/routes';
import {
  AccountCalendars,
  ConnectionNameInput,
  CoverPicture,
  RemoveCalendarsDialog,
} from '@/features/cloud';
import { openRowClass } from '@/lib/selection-classes';
import { HeadButton } from '@/components/head-button';
import { GridList, GridListItem } from '@/components/ui/grid-list';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Button, LinkButton } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  FieldContent,
  FieldDescription,
  FieldError,
  Field,
  FieldLabel,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionContextMenu, ActionMenu, type MenuAction } from '@/components/action-menu';
import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import {
  ArrowsClockwiseIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  CircleIcon,
  MailboxIcon,
  PencilSimpleIcon,
  PlusIcon,
  SparkleIcon,
  TrashIcon,
  WarningCircleIcon,
  WarningIcon,
  CheckIcon,
  XIcon,
} from '@phosphor-icons/react';

interface FormError {
  text: string;
  check?: MailCheckFailure;
}

interface Draft {
  address: string;
  password: string;
  name: string;
  /** Its own name; empty: its default. */
  label: string;
  /** Under every mail it sends: one of one's signatures (`MailSignature`); `null`: none. */
  signatureId: string | null;
  username: string;
  imapHost: string;
  imapPort: string;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  aiReads: boolean;
}

const EMPTY: Draft = {
  address: '',
  password: '',
  name: '',
  label: '',
  signatureId: null,
  username: '',
  imapHost: '',
  imapPort: '993',
  imapSecure: true,
  smtpHost: '',
  smtpPort: '465',
  smtpSecure: true,
  aiReads: true,
};

const draftOf = (account: MailAccount): Draft => ({
  address: account.address,
  password: '',
  name: account.name === account.address ? '' : account.name,
  label: account.label ?? '',
  signatureId: account.signatureId,
  username: account.username,
  imapHost: account.imapHost,
  imapPort: String(account.imapPort),
  imapSecure: account.imapSecure,
  smtpHost: account.smtpHost,
  smtpPort: String(account.smtpPort),
  smtpSecure: account.smtpSecure,
  aiReads: account.aiReads,
});

interface CheckRow {
  label: string;
  steps: { step: MailCheckStep; ok: string; failed: string }[];
}

/** The two servers a mailbox needs, and what is checked at each – in the order it is checked. */
const SERVER_ROWS: CheckRow[] = (
  [
    ['imap', 'Posteingang (IMAP)'],
    ['smtp', 'Postausgang (SMTP)'],
  ] as const
).map(([side, label]) => ({
  label,
  steps: (['erreicht', 'verschlüsselt', 'angemeldet'] as const).map((part, at) => ({
    step: `${side}-${(['server', 'tls', 'login'] as const)[at]}` as MailCheckStep,
    ok: part,
    failed: `nicht ${part}`,
  })),
}));

/**
 * Where checking a mailbox stopped: per server whether it was reached, encrypted and let in –
 * ticked up to the step that failed, not tried after it – and what the server said.
 */
function CheckSteps({ check }: { check: MailCheckFailure }) {
  const failed = MAIL_CHECK_STEPS.indexOf(check.step);
  return (
    <div className="flex flex-col gap-1.5 pl-6.5 text-xs">
      {SERVER_ROWS.map(({ label, steps }) => (
        <div key={label} className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="w-36 shrink-0 text-muted-foreground max-sm:w-full">{label}</span>
          {steps.map(({ step, ok, failed: failedLabel }) => {
            const at = MAIL_CHECK_STEPS.indexOf(step);
            const state = at < failed ? 'ok' : at === failed ? 'failed' : 'open';
            return (
              <span
                key={step}
                className={cn(
                  'flex items-center gap-1',
                  state === 'ok' && 'text-muted-foreground',
                  state === 'failed' && 'font-medium text-destructive',
                  state === 'open' && 'text-muted-foreground',
                )}
              >
                {state === 'ok' ? (
                  <CheckCircleIcon className="size-3.5 shrink-0" />
                ) : state === 'failed' ? (
                  <WarningCircleIcon className="size-3.5 shrink-0" />
                ) : (
                  <CircleIcon className="size-3.5 shrink-0" />
                )}
                {state === 'failed' ? failedLabel : ok}
              </span>
            );
          })}
        </div>
      ))}
      {check.serverSays && (
        <p className="text-muted-foreground">
          Server sagt: <q className="font-mono text-foreground">{check.serverSays}</q>
        </p>
      )}
    </div>
  );
}

/**
 * A mailbox's form, in the page: the address and the password – the servers of the big providers
 * fill in by themselves; any other mail server is typed in („Server selbst eintragen“). Kept only
 * once both servers let it in – the server says why not.
 */
function AccountForm({
  account,
  onDone,
  canCancel = true,
  focus = false,
  focusKey,
  titled = true,
  proposal,
}: {
  /** Changing this one; else a new one. */
  account?: MailAccount;
  /** Kept (`added`: the new one) or given up. */
  onDone: (added?: MailAccount) => void;
  /** Without any mailbox the form is all there is: nothing to go back to. */
  canCancel?: boolean;
  /** Its first choice focused (the page „Neues Postfach“). */
  focus?: boolean;
  /** Asked for again: focused again. */
  focusKey?: string;
  /** Its own heading – not where the page's title says it already. */
  titled?: boolean;
  /** What an agent got ready (`prepare_mailbox`): into the fields, each one once. */
  proposal?: MailPrepared | null;
}) {
  const switchId = useId();
  const ui = useChat();
  const add = useAddMailAccount(ui.workspace.id);
  const update = useUpdateMailAccount(ui.workspace.id);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!focus || !form) return;
    form.scrollIntoView({ block: 'nearest' });
    form.querySelector<HTMLElement>('button, input')?.focus();
  }, [focus, focusKey]);
  const [draft, setDraft] = useState<Draft>(() => (account ? draftOf(account) : EMPTY));
  const [error, setError] = useState<FormError | null>(null);
  const provider = mailProviderOf(draft.address);
  const [own, setOwn] = useState(!!account && !mailProviderOf(account.address));
  // The agent's: everything but the password, which stays as typed. Servers other than a known
  // provider's are its own („Server selbst eintragen“).
  const [taken, setTaken] = useState<MailPrepared | null>(null);
  if (proposal && proposal.at !== taken?.at) {
    setTaken(proposal);
    setDraft((now) => ({
      ...now,
      address: proposal.address,
      name: proposal.name,
      label: proposal.label,
      username: proposal.username === proposal.address ? '' : proposal.username,
      imapHost: proposal.imapHost,
      imapPort: String(proposal.imapPort),
      imapSecure: proposal.imapSecure,
      smtpHost: proposal.smtpHost,
      smtpPort: String(proposal.smtpPort),
      smtpSecure: proposal.smtpSecure,
      aiReads: proposal.aiReads,
    }));
    const preset = mailProviderOf(proposal.address);
    setOwn(
      !!preset && (preset.imapHost !== proposal.imapHost || preset.smtpHost !== proposal.smtpHost),
    );
    setError(null);
  }
  // Then the password is what is left to type: its field focused.
  useEffect(() => {
    if (!taken) return;
    formRef.current?.querySelector<HTMLElement>('input[type="password"]')?.focus();
  }, [taken]);
  // The big providers' servers fill in; anything else is typed (or asked for, once the address shows no preset).
  const manual =
    own || (!provider && draft.address.includes('@') && draft.address.split('@')[1]!.includes('.'));
  // Servers an agent filled in that are not of the address's domain, still as it put them:
  // looked at before the password goes there (what it read could have named someone else's).
  const foreign = taken
    ? mailServersToCheck({ ...taken, address: draft.address }).filter((host) =>
        [draft.imapHost, draft.smtpHost].some(
          (typed) => typed.trim().toLowerCase() === host.toLowerCase(),
        ),
      )
    : [];
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));
  const pending = add.isPending || update.isPending;
  const servers = manual
    ? {
        imapHost: draft.imapHost.trim(),
        imapPort: Number(draft.imapPort) || 993,
        imapSecure: draft.imapSecure,
        smtpHost: draft.smtpHost.trim(),
        smtpPort: Number(draft.smtpPort) || 465,
        smtpSecure: draft.smtpSecure,
      }
    : {
        imapHost: provider?.imapHost ?? '',
        imapPort: 993,
        imapSecure: true,
        smtpHost: provider?.smtpHost ?? '',
        // Microsoft's SMTP takes STARTTLS on 587 only.
        smtpPort: microsoftSmtp(provider?.smtpHost) ? 587 : 465,
        smtpSecure: !microsoftSmtp(provider?.smtpHost),
      };
  // Another server: the kept password does not go there – it is typed again. As the server
  // compares: trimmed, whatever the case.
  const moves =
    !!account &&
    (['imapHost', 'imapPort', 'smtpHost', 'smtpPort'] as const).some(
      (key) => String(servers[key]).toLowerCase() !== String(account[key]).toLowerCase(),
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const input: MailAccountInput = {
      address: draft.address.trim(),
      name: draft.name.trim(),
      label: draft.label.trim(),
      // Changed only.
      ...(account && draft.signatureId !== account.signatureId
        ? { signatureId: draft.signatureId }
        : {}),
      username: (manual && draft.username.trim()) || draft.address.trim(),
      password: draft.password,
      ...servers,
      aiReads: draft.aiReads,
    };
    const done = (text: string, added?: MailAccount) => {
      ui.notify(text);
      onDone(added);
    };
    const refused = (failure: Error) =>
      setError({
        text: failure.message,
        check: failure instanceof ApiError ? failure.mailCheck : undefined,
      });
    if (account) {
      const { password, ...rest } = input;
      update.mutate(
        { id: account.id, ...rest, ...(password ? { password } : {}) },
        { onSuccess: () => done('Postfach gespeichert'), onError: refused },
      );
    } else
      add.mutate(input, {
        onSuccess: (added) => done('Postfach hinzugefügt', added),
        onError: refused,
      });
  };
  // A provider that lets no password in (Outlook): said at once, not after a try (then the
  // refusal says it, once).
  const noPassword = !own ? provider?.noPassword : undefined;
  return (
    // In the page, as wide as it is – no card: the fields side by side where there is room.
    <form
      ref={formRef}
      onSubmit={submit}
      aria-label={account ? `${account.address} ändern` : 'Postfach hinzufügen'}
      className="@container flex w-full flex-col gap-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && canCancel) {
          event.preventDefault();
          onDone();
        }
      }}
    >
      {titled && (
        <h2 className="text-base font-semibold text-foreground">
          {account ? account.address : 'Postfach hinzufügen'}
        </h2>
      )}
      {/* What the agent put in: said first, above what it filled – servers not of the address's
          domain as a warning, before the password field. */}
      {foreign.length > 0 ? (
        <Alert>
          <WarningIcon />
          <AlertTitle>Server prüfen</AlertTitle>
          <AlertDescription>
            {`Vom Agenten eingetragen – ${foreign.join(' und ')} ${foreign.length > 1 ? 'gehören' : 'gehört'} nicht zu ${draft.address.split('@')[1]?.trim() || 'der Adresse'}. Gib dein Passwort nur ein, wenn dein Anbieter genau diese Server nennt.`}
          </AlertDescription>
        </Alert>
      ) : (
        taken && (
          <Alert>
            <SparkleIcon />
            <AlertDescription>
              Vom Agenten eingetragen – prüf die Angaben, gib dein Passwort ein und füge das
              Postfach hinzu.
            </AlertDescription>
          </Alert>
        )
      )}
      <div className="grid items-start gap-x-6 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        <TextField
          isRequired
          value={draft.address}
          onChange={(text) => {
            set('address', text);
            // Another address, another provider: what the last one's servers said is gone.
            setError(null);
          }}
        >
          <Label>E-Mail-Adresse</Label>
          <Input type="email" autoComplete="email" autoFocus={!account} />
          <FieldDescription>
            {provider && !own && !noPassword
              ? `${provider.name} – die Server tragen sich selbst ein.`
              : undefined}
          </FieldDescription>
          <FieldError />
        </TextField>
        <TextField
          isRequired={!account || moves}
          value={draft.password}
          onChange={(text) => set('password', text)}
        >
          <Label>{account && !moves ? 'Passwort (nur wenn es sich ändert)' : 'Passwort'}</Label>
          <Input type="password" autoComplete="current-password" />
          <FieldDescription>
            {noPassword
              ? undefined
              : (!own && provider?.hint) || 'Wo dein Anbieter es verlangt, ein App-Passwort.'}
          </FieldDescription>
          <FieldError />
        </TextField>
        <TextField value={draft.name} onChange={(text) => set('name', text)}>
          <Label>Name beim Senden</Label>
          <Input placeholder={ui.me.name} />
        </TextField>
        <MailboxLabelField
          value={draft.label}
          onChange={(label) => set('label', label)}
          address={draft.address}
          signIn={account?.signIn}
        />
        {account && (
          <SignaturePicker value={draft.signatureId} onChange={(id) => set('signatureId', id)} />
        )}
        {noPassword && error?.text !== noPassword && (
          <Alert className="@xl:col-span-2 @4xl:col-span-3">
            <WarningIcon />
            <AlertTitle>{`${provider!.name} geht hier noch nicht`}</AlertTitle>
            <AlertDescription>{noPassword}</AlertDescription>
          </Alert>
        )}
      </div>
      {provider && (
        <div className="grid items-start gap-x-6 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          <Field orientation="horizontal">
            <FieldLabel htmlFor={switchId}>Server selbst eintragen</FieldLabel>
            <Switch id={switchId} size="sm" isSelected={own} onChange={setOwn} />
          </Field>
        </div>
      )}
      {manual && (
        <div className="grid items-start gap-x-6 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          <TextField
            value={draft.username}
            onChange={(text) => set('username', text)}
            className="@xl:col-span-2 @4xl:col-span-1"
          >
            <Label>Benutzername</Label>
            <Input placeholder={draft.address || 'meist die Adresse'} />
          </TextField>
          {(
            [
              ['imap', 'Posteingang (IMAP)', 'imap.beispiel.de'],
              ['smtp', 'Postausgang (SMTP)', 'smtp.beispiel.de'],
            ] as const
          ).map(([kind, label, placeholder]) => (
            <fieldset key={kind} className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-sm font-medium text-foreground">{label}</legend>
              <div className="flex gap-3">
                <TextField
                  isRequired
                  value={draft[`${kind}Host`]}
                  onChange={(text) => set(`${kind}Host`, text)}
                  className="min-w-0 flex-1"
                >
                  <Label>Server</Label>
                  <Input placeholder={placeholder} />
                  <FieldError />
                </TextField>
                <TextField
                  value={draft[`${kind}Port`]}
                  onChange={(text) => set(`${kind}Port`, text.replace(/\D/g, ''))}
                  className="w-24"
                >
                  <Label>Port</Label>
                  <Input inputMode="numeric" />
                </TextField>
              </div>
              <Field orientation="horizontal">
                <FieldLabel htmlFor={`${switchId}-${kind}`}>Verschlüsselt (SSL/TLS)</FieldLabel>
                <Switch
                  id={`${switchId}-${kind}`}
                  size="sm"
                  isSelected={draft[`${kind}Secure`]}
                  onChange={(on) => set(`${kind}Secure`, on)}
                />
              </Field>
            </fieldset>
          ))}
        </div>
      )}
      <div className="grid items-start gap-x-6 gap-y-4 @xl:grid-cols-2 @4xl:grid-cols-3">
        <AiReads on={draft.aiReads} onChange={(on) => set('aiReads', on)} />
      </div>
      {error && (
        <Alert role="alert" variant="destructive">
          <WarningCircleIcon />
          <AlertDescription>{error.text}</AlertDescription>
          {error.check && (
            <div className="col-span-full mt-2">
              <CheckSteps check={error.check} />
            </div>
          )}
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        {canCancel && (
          <Button variant="ghost" onPress={() => onDone()} size="lg">
            Abbrechen
          </Button>
        )}
        <Button type="submit" isPending={pending} size="lg">
          {pending && <Spinner data-icon="inline-start" />}
          {account ? 'Speichern' : 'Hinzufügen'}
        </Button>
      </div>
    </form>
  );
}

const microsoftSmtp = (host: string | undefined) =>
  host === 'smtp.office365.com' || host === 'smtp-mail.outlook.com';

/**
 * The mailbox's own name – as it shows on the mail page; empty, it is called by its default
 * (the provider or the domain), which stands as the hint.
 */
function MailboxLabelField({
  value,
  onChange,
  address,
  signIn,
}: {
  value: string;
  onChange: (label: string) => void;
  address: string;
  signIn?: MailAccount['signIn'] | undefined;
}) {
  const fallback = address.includes('@') ? mailboxDefaultLabel({ address, signIn }) : undefined;
  return (
    <TextField value={value} onChange={onChange}>
      <Label>Name des Postfachs</Label>
      <Input placeholder={fallback ?? 'Arbeit, Privat …'} maxLength={MAX_MAILBOX_LABEL} />
    </TextField>
  );
}

/** „Keine“ in the picker: no signature under its mails. */
const NO_SIGNATURE = 'keine';

/**
 * What stands under every mail the mailbox sends: one of one's signatures (Einstellungen ›
 * Signaturen, the user, 2026-12-20), or none.
 */
function SignaturePicker({
  value,
  onChange,
  labelled = true,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Its own label over it – without, it stands in a details row that names it. */
  labelled?: boolean;
}) {
  const ui = useChat();
  const signatures = useMailSignatures(ui.workspace.id).data ?? [];
  return (
    <Select
      value={value ?? NO_SIGNATURE}
      onChange={(key) => onChange(key === NO_SIGNATURE || key === null ? null : String(key))}
      {...(!labelled && { 'aria-label': 'Signatur' })}
    >
      {labelled && <Label>Signatur</Label>}
      <SelectTrigger className={labelled ? 'w-full' : undefined}>
        <SelectValue />
      </SelectTrigger>
      {/* Wider than its trigger: flush with its left edge, not centred under it (the user). */}
      <SelectContent placement="bottom start">
        <SelectGroup>
          <SelectItem id={NO_SIGNATURE}>Keine</SelectItem>
          {signatures.map((each) => (
            <SelectItem key={each.id} id={each.id} textValue={each.name}>
              {each.name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

/** The AI reading along – the same switch and words for every mailbox. */
function AiReads({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const switchId = useId();
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={switchId}>KI liest neue Mails mit</FieldLabel>
        <FieldDescription>
          {on
            ? 'Die KI dieses Workspace liest neue Mails mit – für „KI zur Mail“ neben der Mail, passende Dateien und Spam. Zum Nachschlagen im Web gehen nur Name und Firma des Absenders hinaus, keine Adressen.'
            : 'Die KI liest eine Mail nur, wenn du sie darum bittest – im Menü „Von der KI einschätzen lassen“ oder mit „Zusammenfassen“ in „KI zur Mail“.'}
        </FieldDescription>
      </FieldContent>
      <Switch id={switchId} size="sm" isSelected={on} onChange={onChange} />
    </Field>
  );
}

/**
 * „Neues Postfach“ at the top right of „Postfächer“ (as „Neuer Bereich“ on „Bereiche“): to the
 * page with the form alone (`newMailboxPath`).
 */
export function NewMailboxButton() {
  const ui = useChat();
  return <HeadButton href={ui.newMailboxPath} label="Neues Postfach" icon={PlusIcon} />;
}

/** The mail page on a mailbox: where a new one is gone to once it is there. */
const mailboxHref = (mailPath: string, accountId: string) =>
  `${mailPath}?postfach=${encodeURIComponent(accountId)}`;

/**
 * „Neues Postfach“, a page of its own: the form alone – the other mailboxes stay on
 * „Postfächer“ – and beside it (`aside`, the agent that helps to set it up). Once the mailbox is
 * there, its mail opens; „Abbrechen“ and Esc go back to „Postfächer“.
 */
export function NewMailbox() {
  const ui = useChat();
  // Members and admins give agents work (as the server says).
  const helps = canCreateDecks(ui.workspace.role);
  const navigate = useNavigate();
  const accounts = useMailAccounts(ui.workspace.id);
  // What an agent got ready – not one that is a mailbox meanwhile.
  const prepared = useMailPrepared(ui.workspace.id).data;
  const proposal =
    prepared &&
    accounts.data &&
    !accounts.data.some((each) => each.address.toLowerCase() === prepared.address.toLowerCase())
      ? prepared
      : null;
  const added = (account: MailAccount) =>
    void navigate(mailboxHref(ui.mailPath, account.id), { replace: true });
  const done = (account?: MailAccount) =>
    account ? added(account) : void navigate(ui.mailAccountsPath);
  return (
    <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] xl:items-start">
      {helps && (
        <div className="xl:sticky xl:top-0 xl:order-last">
          <MailboxHelper />
        </div>
      )}
      <AccountForm
        onDone={done}
        canCancel={(accounts.data?.length ?? 0) > 0}
        focus={!helps}
        titled={false}
        proposal={proposal}
      />
    </div>
  );
}

/** Which mailbox stands open beside the list (`?offen=`): its details in the right half. */
const OPEN_PARAM = 'offen';

/** How a mailbox signs in, said in its details. */
const signInText = (account: MailAccount) =>
  account.signIn === 'password'
    ? 'Mit Passwort'
    : account.signIn === 'cell'
      ? `Mit deiner Anmeldung bei ${PRODUCT_NAME}`
      : `Mit deinem Konto bei ${MAIL_OAUTH_LABELS[account.signIn]}`;

/** Two letters of its name, as a person's picture („Arbeit“ → AR, „Tom Becker“ → TB). */
export const initialsOf = (text: string) => {
  const words = text
    .replace(/@.*/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (
    words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : (words[0] ?? '?').slice(0, 2)
  ).toUpperCase();
};

/**
 * A mailbox in „Postfächer“ as an area in „Bereiche“'s list (the user, 2026-12-21): two of the
 * page's rows high, its picture in them as over its head (`CoverPicture`), running out downwards;
 * in the second row its mark, its name, after it muted its address and how it does, its menu.
 */
function MailboxRow({
  account,
  label,
  line,
  isOpen,
  renaming,
  onRenamed,
  actions,
  cover,
}: {
  account: MailAccount;
  label: string;
  line: string;
  cover: MailboxCover | null;
  isOpen: boolean;
  renaming: boolean;
  onRenamed: () => void;
  actions: MenuAction[];
}) {
  const menu = useRowMenu();
  const broken = account.state === 'error' || account.state === 'signin';
  return (
    <GridListItem
      id={account.id}
      textValue={label}
      {...menu.props}
      className={cn(
        pageRowClass,
        twoRowsClass,
        'isolate flex cursor-pointer items-end gap-3 overflow-hidden',
        ROW_MENU_CLASS,
        isOpen && openRowClass,
      )}
    >
      {cover && (
        <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <CoverPicture cover={cover} />
        </span>
      )}
      <span className={rowMarkClass}>
        <Avatar size="sm" className={SQUARE_AVATAR}>
          <AvatarFallback>{initialsOf(label)}</AvatarFallback>
        </Avatar>
      </span>
      <span className="flex h-8 pointer-coarse:h-9 min-w-0 flex-1 items-center gap-2 text-sm">
        {renaming ? (
          <MailboxNameInput
            account={account}
            shown={label}
            onDone={onRenamed}
            className="mx-0 w-full max-w-80 ring-inset"
          />
        ) : (
          <span className="shrink-0 truncate">{label}</span>
        )}
        {account.state === 'error' ? (
          <Badge variant="destructive">Fehler</Badge>
        ) : account.state === 'signin' ? (
          <Badge variant="outline">Nicht verbunden</Badge>
        ) : null}
        {!renaming && (
          <span
            className={cn('min-w-0 truncate', !isOpen && 'text-muted-foreground')}
            title={broken ? (account.error ?? undefined) : undefined}
          >
            {line}
          </span>
        )}
      </span>
      <span className="flex h-8 pointer-coarse:h-9 shrink-0 items-center">
        <ActionMenu
          label={`Aktionen für ${account.address}`}
          actions={actions}
          triggerSize="icon-sm"
        />
      </span>
      {menu.at && (
        <ActionContextMenu
          label={`Aktionen für ${account.address}`}
          actions={actions}
          at={menu.at}
          onClose={menu.close}
        />
      )}
    </GridListItem>
  );
}

/** One line of a mailbox's details: what, and its value muted beside it. */
function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Narrow (its part's width, `@container`): what above its value. Each a row high, as a
    // field (`h-8`): the same in view and changing.
    <div className="grid items-start gap-0.5 text-sm @md:grid-cols-[9rem_minmax(0,1fr)] @md:gap-4">
      <dt className="flex min-h-8 pointer-coarse:min-h-9 items-center text-muted-foreground">
        {label}
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** The rows of a part. */
const DETAIL_ROWS = 'flex flex-col gap-2';

/**
 * A value in view, its text where a field's text stands (inside its border and padding, as
 * `Input` and `SelectTrigger`): changing it, nothing moves.
 */
function DetailValue({ muted = false, children }: { muted?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex min-h-8 pointer-coarse:min-h-9 items-center border border-transparent px-2.5 py-1',
        muted && 'text-muted-foreground',
      )}
    >
      {children}
    </div>
  );
}

/**
 * A mailbox's details – looked at or changed in the same parts and rows (the user, 2026-12-20:
 * „basically die gleiche, nur bearbeitbar“): every row one row high (`DetailRow`), a value in
 * view where its field's text stands, a field's placeholder what the view shows dimmed – nothing
 * moves between the two. Changing: „Abbrechen | Speichern“ in the head send this form (`formId`).
 * Address and servers change only where it signs in with a password; another server asks for
 * the password again.
 */
function MailboxBody({
  account,
  editing,
  formId,
  update,
  onDone,
}: {
  account: MailAccount;
  editing: boolean;
  formId: string;
  update: ReturnType<typeof useUpdateMailAccount>;
  onDone: () => void;
}) {
  const ui = useChat();
  const signatures = useMailSignatures(ui.workspace.id).data ?? [];
  const rules = (useMailAutoRules(ui.workspace.id).data ?? []).filter(
    (rule) => rule.accountId === account.id,
  );
  const byPassword = account.signIn === 'password';
  const switchId = useId();
  // Taken anew each time it opens for changing (`key` in `MailboxDetails`).
  const [draft, setDraft] = useState(() => ({
    name: account.name === account.address ? '' : account.name,
    label: account.label ?? '',
    address: account.address,
    username: account.username === account.address ? '' : (account.username ?? ''),
    password: '',
    imapHost: account.imapHost ?? '',
    imapPort: String(account.imapPort ?? 993),
    imapSecure: account.imapSecure ?? true,
    smtpHost: account.smtpHost ?? '',
    smtpPort: String(account.smtpPort ?? 465),
    smtpSecure: account.smtpSecure ?? true,
    signatureId: account.signatureId,
    aiReads: account.aiReads,
  }));
  const [error, setError] = useState<FormError | null>(null);
  const fail = (failure: Error) => ui.notify(failure.message, 'danger');
  const set = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));
  // Another server: the kept password does not go there – typed again (as the server compares).
  const moves =
    editing &&
    byPassword &&
    (
      [
        ['imapHost', draft.imapHost.trim()],
        ['imapPort', Number(draft.imapPort) || 993],
        ['smtpHost', draft.smtpHost.trim()],
        ['smtpPort', Number(draft.smtpPort) || 465],
      ] as const
    ).some(([key, now]) => String(now).toLowerCase() !== String(account[key]).toLowerCase());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    update.mutate(
      {
        id: account.id,
        name: draft.name.trim(),
        label: draft.label.trim(),
        ...(draft.signatureId !== account.signatureId ? { signatureId: draft.signatureId } : {}),
        aiReads: draft.aiReads,
        ...(byPassword && {
          address: draft.address.trim(),
          username: draft.username.trim() || draft.address.trim(),
          imapHost: draft.imapHost.trim(),
          imapPort: Number(draft.imapPort) || 993,
          imapSecure: draft.imapSecure,
          smtpHost: draft.smtpHost.trim(),
          smtpPort: Number(draft.smtpPort) || 465,
          smtpSecure: draft.smtpSecure,
          ...(draft.password ? { password: draft.password } : {}),
        }),
      },
      {
        // Saved: the details show it – no toast.
        onSuccess: () => onDone(),
        onError: (failure) =>
          setError({
            text: failure.message,
            check: failure instanceof ApiError ? failure.mailCheck : undefined,
          }),
      },
    );
  };
  const address = editing ? draft.address : account.address;
  const signatureId = editing ? draft.signatureId : account.signatureId;
  const signature = signatures.find((one) => one.id === signatureId)?.text ?? null;
  const aiReads = editing ? draft.aiReads : account.aiReads;
  /** A text field where the view's value stands; its placeholder what the view shows dimmed. */
  const field = (
    key: 'label' | 'name' | 'address' | 'username' | 'password',
    label: string,
    shown: string,
    placeholder: string,
    input: Partial<ComponentProps<typeof Input>> = {},
  ) =>
    editing ? (
      <TextField
        aria-label={label}
        value={draft[key]}
        onChange={(text) => set(key, text)}
        isRequired={key === 'address' || (key === 'password' && moves)}
      >
        <Input placeholder={placeholder} {...input} />
      </TextField>
    ) : (
      <DetailValue muted={!shown}>{shown || placeholder}</DetailValue>
    );
  const server = (kind: 'imap' | 'smtp', label: string) => (
    <DetailRow label={label}>
      {editing ? (
        <span className="flex min-w-0 items-center gap-3">
          <TextField
            aria-label={`${label}: Server`}
            isRequired
            value={draft[`${kind}Host`]}
            onChange={(text) => set(`${kind}Host`, text)}
            className="min-w-0 flex-1"
          >
            <Input placeholder={`${kind}.beispiel.de`} />
          </TextField>
          <TextField
            aria-label={`${label}: Port`}
            value={draft[`${kind}Port`]}
            onChange={(text) => set(`${kind}Port`, text.replace(/\D/g, ''))}
            className="w-20"
          >
            <Input inputMode="numeric" />
          </TextField>
          <span className="flex shrink-0">
            <Field orientation="horizontal">
              <Switch
                id={`${switchId}-${kind}`}
                size="sm"
                isSelected={draft[`${kind}Secure`]}
                onChange={(on) => set(`${kind}Secure`, on)}
              />
              <FieldLabel htmlFor={`${switchId}-${kind}`}>SSL</FieldLabel>
            </Field>
          </span>
        </span>
      ) : (
        <DetailValue>
          {`${account[`${kind}Host`]}:${account[`${kind}Port`]}${account[`${kind}Secure`] ? ' | SSL' : ''}`}
        </DetailValue>
      )}
    </DetailRow>
  );
  return (
    <form
      id={formId}
      onSubmit={submit}
      aria-label={editing ? `${account.address} ändern` : undefined}
      // Its width decides: labels beside the values, or over them (`DetailRow`).
      className="@container flex flex-col gap-6"
      onKeyDown={(event) => {
        if (editing && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          onDone();
        }
        // Enter in a field saves, as a form with its submit button would.
        if (editing && event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}
    >
      {error && (
        <Alert role="alert" variant="destructive">
          <WarningCircleIcon />
          <AlertDescription>{error.text}</AlertDescription>
          {error.check && (
            <div className="col-span-full mt-2">
              <CheckSteps check={error.check} />
            </div>
          )}
        </Alert>
      )}
      <dl className={DETAIL_ROWS}>
        <DetailRow label="Postfach">
          {field(
            'label',
            'Name des Postfachs',
            account.label ?? '',
            mailboxDefaultLabel({ address, signIn: account.signIn }),
            { maxLength: MAX_MAILBOX_LABEL },
          )}
        </DetailRow>
        <DetailRow label="Name beim Senden">
          {field(
            'name',
            'Name beim Senden',
            account.name === account.address ? '' : account.name,
            ui.me.name,
          )}
        </DetailRow>
        <DetailRow label="Adresse">
          {byPassword ? (
            field('address', 'E-Mail-Adresse', account.address, '', {
              type: 'email',
              autoComplete: 'email',
            })
          ) : (
            <DetailValue>{account.address}</DetailValue>
          )}
        </DetailRow>
        {/* In view picked at once – the words under it change with it. */}
        <DetailRow label="Signatur">
          <SignaturePicker
            labelled={false}
            value={signatureId}
            onChange={(id) =>
              editing
                ? set('signatureId', id)
                : update.mutate({ id: account.id, signatureId: id }, { onError: fail })
            }
          />
        </DetailRow>
        <DetailRow label="Unter jeder Mail">
          <DetailValue muted={!signature}>
            <span className="whitespace-pre-wrap">{signature ?? 'Keine Signatur'}</span>
          </DetailValue>
        </DetailRow>
        {/* Its rules live in Einstellungen › Automatisch, one place for all mailboxes; here how
            many, a click there on this mailbox's alone – one alone opened (the user, 2026-12-21). */}
        <DetailRow label="Automatisch">
          <DetailValue>
            <Link
              href={`${routes.cloudMailAccounts(ui.workspace.id)}?${new URLSearchParams({
                tab: 'automatisch',
                postfach: account.id,
                ...(rules.length === 1 && rules[0] && { offen: rules[0].id }),
              })}`}
            >
              {rules.length === 0
                ? 'Keine Regel'
                : rules.length === 1
                  ? '1 Regel'
                  : `${rules.length} Regeln`}
            </Link>
          </DetailValue>
        </DetailRow>
      </dl>
      <Separator />
      <dl className={DETAIL_ROWS}>
        <DetailRow label="Anmeldung">
          <DetailValue>{signInText(account)}</DetailValue>
        </DetailRow>
        <DetailRow label="Zuletzt abgerufen">
          <DetailValue>
            {account.lastSyncAt ? formatRelativeTime(account.lastSyncAt) : 'Noch nie'}
          </DetailValue>
        </DetailRow>
        {byPassword && (
          <>
            <DetailRow label="Benutzername">
              {field(
                'username',
                'Benutzername',
                account.username === account.address ? '' : (account.username ?? ''),
                address,
              )}
            </DetailRow>
            {server('imap', 'Eingang (IMAP)')}
            {server('smtp', 'Ausgang (SMTP)')}
            <DetailRow label="Passwort">
              {field(
                'password',
                'Passwort',
                '',
                moves ? 'Für den neuen Server' : 'Verschlüsselt gespeichert',
                { type: 'password', autoComplete: 'current-password' },
              )}
            </DetailRow>
          </>
        )}
      </dl>
      <Separator />
      <dl className={DETAIL_ROWS}>
        <DetailRow label="Ordner">
          {/* Its folders as they are read: the row's height, the pills where a value's text starts. */}
          <DetailValue>
            <span className="flex flex-wrap gap-2">
              {account.folders.map((folder) => (
                <Badge key={folder.key} variant={folder.role ? 'secondary' : 'outline'}>
                  {folder.name}
                </Badge>
              ))}
            </span>
          </DetailValue>
        </DetailRow>
      </dl>
      <Separator />
      <dl className={DETAIL_ROWS}>
        <DetailRow label="KI liest mit">
          {/* The words where they stand in view; the switch after them. */}
          <DetailValue>
            <span className="flex items-center gap-3">
              {aiReads
                ? 'Ja – neue Mails liest die KI von selbst.'
                : 'Nein – nur wenn du sie darum bittest.'}
              {editing && (
                <Switch
                  aria-label="KI liest mit"
                  size="sm"
                  isSelected={draft.aiReads}
                  onChange={(on) => set('aiReads', on)}
                />
              )}
            </span>
          </DetailValue>
        </DetailRow>
      </dl>
    </form>
  );
}

/** An account's calendars among its details – its own part, outside the form: each change counts at once. */
function CalendarsPart({ accountId, off = false }: { accountId: string; off?: boolean }) {
  return (
    <dl className={cn('@container', DETAIL_ROWS)}>
      <DetailRow label="Kalender">
        <AccountCalendars accountId={accountId} off={off} />
      </DetailRow>
    </dl>
  );
}

/**
 * Calendars connected without their mailbox, opened beside the list as a mailbox is: their name,
 * the calendars, „Entfernen“.
 */
function ConnectionDetails({
  connection,
  renaming,
  onRename,
  onRemove,
  onClose,
}: {
  connection: CalendarConnection;
  renaming: boolean;
  onRename: (renaming: boolean) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const label = connection.label || connection.address;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 items-center gap-3">
        <Avatar className={SQUARE_AVATAR}>
          <AvatarFallback>{initialsOf(label)}</AvatarFallback>
        </Avatar>
        {renaming ? (
          <div className="flex min-w-0 flex-1">
            <ConnectionNameInput
              account={{ ...connection, id: connection.accountId }}
              onDone={() => onRename(false)}
            />
          </div>
        ) : (
          <h2 className="flex min-w-0 flex-1 items-center gap-2 font-semibold">
            <span className="truncate">{label}</span>
            <Badge variant="outline">
              {connection.signedOut ? 'Nicht verbunden' : 'Nur Kalender'}
            </Badge>
          </h2>
        )}
        <ActionMenu
          label={`Aktionen für ${label}`}
          actions={[
            { label: 'Umbenennen', icon: <PencilSimpleIcon />, onSelect: () => onRename(true) },
            {
              label: 'Kalender entfernen',
              icon: <TrashIcon />,
              tone: 'danger' as const,
              onSelect: onRemove,
            },
          ]}
        />
        <Button variant="ghost" size="icon" aria-label="Schließen" onPress={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <CalendarsPart accountId={connection.accountId} />
      </div>
    </div>
  );
}

/**
 * One mailbox's details beside the list (the user, 2026-12-20): how it does, what it sends
 * under, how it gets in, its folders, the AI and its calendars – „Bearbeiten“ turns it into its
 * form, in its place.
 */
function MailboxDetails({
  account,
  label,
  calendars,
  onClose,
  onRemoveCalendars,
  onDelete,
}: {
  account: MailAccount;
  label: string;
  /** It has some in the calendar: they can be taken out again. */
  calendars: boolean;
  onClose: () => void;
  onRemoveCalendars: () => void;
  onDelete: () => void;
}) {
  const ui = useChat();
  const sync = useSyncMailAccount(ui.workspace.id);
  const update = useUpdateMailAccount(ui.workspace.id);
  const [editing, setEditing] = useState(false);
  const formId = useId();
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  const broken = account.state === 'error' || account.state === 'signin';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Its head stays; what is under it rolls. */}
      {/* One row high: the avatar as big as a row, no address under it – the details say it
          (the user, 2026-12-20). */}
      <div className="flex shrink-0 items-center gap-3">
        <Avatar className={SQUARE_AVATAR}>
          <AvatarFallback>{initialsOf(label)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="truncate">{label}</span>
            {account.state === 'error' ? (
              <Badge variant="destructive">Fehler</Badge>
            ) : account.state === 'signin' ? (
              <Badge variant="outline">Nicht verbunden</Badge>
            ) : (
              <Badge variant="secondary">Verbunden</Badge>
            )}
          </h2>
        </div>
        {editing ? (
          // Changing it: given up or kept, plain icons as the others, where Abrufen and Bearbeiten stood
          // (the user, 2026-12-20); Speichern sends its form (`MailboxBody`).
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Abbrechen"
              onPress={() => setEditing(false)}
            >
              <XIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Speichern"
              // Not a submit button: the click that opened it (Bearbeiten, at this place) lands
              // on it once it shows and would send it at once. A press of its own sends the form.
              onPress={() =>
                (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit()
              }
              isPending={update.isPending}
            >
              <CheckIcon />
            </Button>
          </>
        ) : (
          <>
            {account.state !== 'signin' && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Jetzt abrufen"
                onPress={() =>
                  sync.mutate(account.id, {
                    onSuccess: () => ui.notify('Abgerufen'),
                    onError: fail,
                  })
                }
              >
                <ArrowsClockwiseIcon />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Bearbeiten"
              onPress={() => setEditing(true)}
            >
              <PencilSimpleIcon />
            </Button>
          </>
        )}
        {/* Menu and close stay while it is changed (the user, 2026-12-20). */}
        {/* Its calendars and removing it behind its menu, as its row's and a mail's head (the
            user, 2026-12-20); the firm's mailbox has neither. */}
        {account.signIn !== 'cell' && (
          <ActionMenu
            label={`Aktionen für ${label}`}
            actions={[
              ...(calendars
                ? [
                    {
                      label: 'Kalender entfernen',
                      icon: <TrashIcon />,
                      tone: 'danger' as const,
                      onSelect: onRemoveCalendars,
                    },
                  ]
                : []),
              {
                label: 'Entfernen',
                icon: <TrashIcon />,
                tone: 'danger' as const,
                onSelect: onDelete,
              },
            ]}
          />
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Schließen"
          // Changing: given up, then closed.
          onPress={() => {
            setEditing(false);
            onClose();
          }}
        >
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        <div className="flex flex-col gap-6">
          {broken && (
            <Alert variant="destructive">
              <WarningCircleIcon />
              <AlertTitle>
                {account.state === 'signin' ? 'Nicht verbunden' : 'Nicht erreichbar'}
              </AlertTitle>
              <AlertDescription>
                {account.error ?? 'Das Postfach antwortet gerade nicht.'}
              </AlertDescription>
            </Alert>
          )}
          <MailboxBody
            // Changing starts from what it is now, each time.
            key={editing ? 'changing' : 'view'}
            account={account}
            editing={editing}
            formId={formId}
            update={update}
            onDone={() => setEditing(false)}
          />
          {/* The firm's mailbox brings no calendars. */}
          {account.signIn !== 'cell' && (
            <>
              <Separator />
              <CalendarsPart accountId={account.id} off={!account.calendars} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * „Postfächer“: one's mailboxes in this workspace as the mail list – a row each, two lines high
 * (the user, 2026-12-20); one opened, its details in the right half (`MailboxDetails`). Changed
 * or removed here (on the server everything stays; its calendars stay in the calendar), its calendars
 * with it (the user, 2026-12-22). Below, dimmed, calendars connected without their mailbox – opened
 * as a mailbox is, „Verbinden“ adds it. A new one is added on its own page.
 */
export function MailAccounts() {
  const ui = useChat();
  const accounts = useMailAccounts(ui.workspace.id);
  const noMailbox = useNoMailboxMessage(
    'Trag dein Postfach ein – Gmail, iCloud oder jeden anderen Mail-Server.',
  );
  const sync = useSyncMailAccount(ui.workspace.id);
  const remove = useDeleteMailAccount(ui.workspace.id);
  const addMailbox = useAddMailboxToCalendars(ui.workspace.id);
  // Its other use, said quietly in its line: its calendars in the calendar.
  const calendars = useCalendars(ui.workspace.id).data ?? [];
  // Each its picture behind its row, and which signature it takes (the user, 2026-12-20).
  const covers = useMailboxCovers(ui.workspace.id).data;
  const signatures = useMailSignatures(ui.workspace.id).data ?? [];
  const signatureOf = (account: MailAccount) =>
    signatures.find((one) => one.id === account.signatureId)?.name;
  const connections = useCalendarConnections(ui.workspace.id).data ?? [];
  const hasCalendars = (account: MailAccount) =>
    account.calendars && calendars.some((each) => each.mailAccountId === account.id);
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<MailAccount | null>(null);
  /** Whose calendars go, once asked. */
  const [dropping, setDropping] = useState<
    ComponentProps<typeof RemoveCalendarsDialog>['account'] | null
  >(null);
  const openId = params.get(OPEN_PARAM);
  const setOpen = (id: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (id) next.set(OPEN_PARAM, id);
        else next.delete(OPEN_PARAM);
        return next;
      },
      { replace: true },
    );
  const actionsFor = (account: MailAccount): MenuAction[] => [
    // Opening it first, under Post's own sign: its mails in Post, not its details (the user,
    // 2026-12-20) – those open by its row.
    {
      label: 'Öffnen',
      icon: <MailboxIcon />,
      onSelect: () => void navigate(mailboxHref(ui.mailPath, account.id)),
    },
    ...(account.state !== 'signin'
      ? [
          {
            label: 'Jetzt abrufen',
            icon: <ArrowsClockwiseIcon />,
            onSelect: () =>
              sync.mutate(account.id, {
                onSuccess: () => ui.notify('Abgerufen'),
                onError: fail,
              }),
          },
        ]
      : []),
    {
      label: 'Umbenennen',
      icon: <PencilSimpleIcon />,
      onSelect: () => setRenaming(account.id),
    },
    // The firm's mailbox comes with one's account: no calendars here, none to remove.
    ...(account.signIn === 'cell'
      ? []
      : [
          {
            label: 'Kalender verwalten',
            icon: <CalendarBlankIcon />,
            onSelect: () => setOpen(account.id),
          },
          {
            label: 'Entfernen',
            icon: <TrashIcon />,
            tone: 'danger' as const,
            onSelect: () => setDeleting(account),
          },
        ]),
  ];
  const fail = (error: Error) => ui.notify(error.message, 'danger');
  // `#hinzufuegen` was the form under the list: links with it go on to its page.
  if (location.hash === ADD_MAILBOX_HASH) return <Navigate to={ui.newMailboxPath} replace />;
  if (!accounts.data) return null;
  const list = accounts.data;
  const labels = mailboxLabels(list);
  const open = list.find((each) => each.id === openId) ?? null;
  const openConnection = connections.find((each) => each.accountId === openId) ?? null;
  const addMailboxOf = (connection: (typeof connections)[number]) =>
    addMailbox.mutate(connection.accountId, {
      onSuccess: () => ui.notify(`${connection.address} hinzugefügt`),
      onError: fail,
    });
  return (
    <>
      <ListSplit
        widthKey={SETTINGS_WIDTH}
        listClassName="gap-6"
        list={
          <>
            {list.length === 0 && connections.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle role="heading" aria-level={2}>
                    Noch kein Postfach
                  </EmptyTitle>
                  <EmptyDescription>{noMailbox}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <LinkButton href={ui.newMailboxPath} size="lg">
                    Postfach hinzufügen
                    <PlusIcon data-icon="inline-end" />
                  </LinkButton>
                </EmptyContent>
              </Empty>
            ) : (
              // Right under the tabs, no row free over them (the user, 2026-12-21).
              <div className="flex flex-col">
                <div
                  className={pageRowsClass}
                  // Esc closes the open one, as a mail's.
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && open) setOpen(null);
                  }}
                >
                  <GridList
                    aria-label="Postfächer"
                    className={pageRowsClass}
                    onAction={(key) => setOpen(openId === key ? null : String(key))}
                  >
                    {list.map((account) => {
                      const isOpen = account.id === open?.id;
                      const label = labels.get(account.id) ?? account.address;
                      return (
                        <MailboxRow
                          key={account.id}
                          account={account}
                          label={label}
                          isOpen={isOpen}
                          renaming={renaming === account.id}
                          onRenamed={() => setRenaming(null)}
                          actions={actionsFor(account)}
                          // Its own, else the one its head shows too (`DEFAULT_COVER`); none while they load.
                          cover={covers ? (covers[account.id] ?? DEFAULT_COVER) : null}
                          line={
                            account.state === 'error' || account.state === 'signin'
                              ? (account.error ?? 'Nicht erreichbar')
                              : [
                                  account.address,
                                  account.lastSyncAt
                                    ? `Abgerufen ${formatRelativeTime(account.lastSyncAt)}`
                                    : null,
                                  hasCalendars(account) ? 'Auch Kalender' : null,
                                  signatureOf(account)
                                    ? `Signatur „${signatureOf(account)}“`
                                    : 'Keine Signatur',
                                ]
                                  .filter(Boolean)
                                  .join(' | ')
                          }
                        />
                      );
                    })}
                    {connections.map((connection) => {
                      const isOpen = connection.accountId === openId;
                      return (
                        <GridListItem
                          key={connection.accountId}
                          id={connection.accountId}
                          textValue={connection.label || connection.address}
                          className={cn(
                            pageRowClass,
                            twoRowsClass,
                            'flex cursor-pointer gap-3',
                            isOpen && openRowClass,
                          )}
                        >
                          <Avatar className={cn(SQUARE_AVATAR, !isOpen && 'opacity-50')}>
                            <AvatarFallback>
                              {initialsOf(connection.label || connection.address)}
                            </AvatarFallback>
                          </Avatar>
                          <div
                            className={cn(
                              'flex min-w-0 flex-1 flex-col',
                              !isOpen && 'text-muted-foreground',
                            )}
                          >
                            <span className="truncate text-sm font-medium">
                              {connection.label || connection.address}
                            </span>
                            <span className="truncate text-xs">
                              {[
                                connection.label ? connection.address : null,
                                'Postfach nicht verbunden',
                                'Auch Kalender',
                              ]
                                .filter(Boolean)
                                .join(' | ')}
                            </span>
                          </div>
                          {/* Its mailbox can be added here by its password alone. */}
                          {connection.signIn === 'password' && (
                            <Button
                              variant={isOpen ? 'ghost' : 'outline'}
                              isPending={
                                addMailbox.isPending &&
                                addMailbox.variables === connection.accountId
                              }
                              onPress={() => addMailboxOf(connection)}
                            >
                              {addMailbox.isPending &&
                                addMailbox.variables === connection.accountId && (
                                  <Spinner data-icon="inline-start" />
                                )}
                              Verbinden
                            </Button>
                          )}
                        </GridListItem>
                      );
                    })}
                  </GridList>
                </div>
              </div>
            )}
            {list.length > 0 && <MailRules />}
          </>
        }
        detail={
          open ? (
            <MailboxDetails
              key={open.id}
              account={open}
              label={labels.get(open.id) ?? open.address}
              calendars={hasCalendars(open)}
              onClose={() => setOpen(null)}
              onRemoveCalendars={() =>
                setDropping({ id: open.id, address: open.address, connection: false })
              }
              onDelete={() => setDeleting(open)}
            />
          ) : (
            openConnection && (
              <ConnectionDetails
                key={openConnection.accountId}
                connection={openConnection}
                renaming={renaming === openConnection.accountId}
                onRename={(on) => setRenaming(on ? openConnection.accountId : null)}
                onRemove={() =>
                  setDropping({
                    id: openConnection.accountId,
                    address: openConnection.address,
                    connection: true,
                  })
                }
                onClose={() => setOpen(null)}
              />
            )
          )
        }
      />
      {dropping && <RemoveCalendarsDialog account={dropping} onClose={() => setDropping(null)} />}
      {deleting && (
        <ConfirmDialog
          onClose={() => setDeleting(null)}
          title={`${deleting.address} entfernen?`}
          description={
            hasCalendars(deleting)
              ? 'Seine Mails verschwinden hier, seine Kalender bleiben im Kalender. Auf dem Mail-Server bleibt alles.'
              : 'Seine Mails verschwinden hier. Auf dem Mail-Server bleibt alles.'
          }
          confirmLabel="Entfernen"
          confirmIcon={TrashIcon}
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(deleting.id, {
              onSuccess: () => {
                ui.notify(`${deleting.address} entfernt`);
                if (deleting.id === openId) setOpen(null);
                setDeleting(null);
              },
              onError: fail,
            })
          }
        />
      )}
    </>
  );
}
