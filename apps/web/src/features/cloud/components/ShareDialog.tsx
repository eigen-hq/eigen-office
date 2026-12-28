import { useMemo, useRef, useState } from 'react';
import {
  Autocomplete,
  FieldInputContext,
  Provider,
  SelectableCollectionContext,
} from 'react-aria-components';
import type { CloudNode, CloudPerson, CloudShare, CloudShareRole } from '@slider/shared';
import {
  useCloudHome,
  useCloudNode,
  useCloudPeople,
  useCreateCloudShare,
  useRemoveCloudShare,
  useUpdateCloudShare,
} from '@/lib/api';
import { DAY, formatDay, pluralize } from '@/lib/format';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { FILE_KINDS } from '../lib/kinds';
import { ownAreaName } from '../lib/areas';
import { AreaMark } from './AreaMark';
import { FileName } from './FileName';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover } from '@/components/ui/popover';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { TextField } from '@/components/ui/text-field';
import { UserAvatar } from '@/components/user-avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { showToast } from '@/lib/toast';
import {
  GlobeIcon,
  LinkBreakIcon,
  LinkSimpleIcon,
  LockSimpleIcon,
  UserPlusIcon,
  XIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const ROLES = [
  { value: 'view', label: t('Kann ansehen') },
  { value: 'edit', label: t('Kann bearbeiten') },
] as const satisfies readonly { value: CloudShareRole; label: string }[];

const EXPIRIES = [
  { value: 'never', label: t('Läuft nicht ab') },
  { value: '7', label: t('Läuft in 7 Tagen ab') },
  { value: '30', label: t('Läuft in 30 Tagen ab') },
] as const;
type Expiry = (typeof EXPIRIES)[number]['value'];

/**
 * „Teilen“ in one step: a person of the workspace and what they may do, who reaches it already
 * through where it lies. Where the instance offers links (off unless it says so): one switch, a
 * link for people outside, to look and load only.
 */
export function ShareDialog({
  workspaceId,
  node,
  userId,
  onClose,
}: {
  workspaceId: string;
  node: CloudNode;
  userId: string;
  onClose: () => void;
}) {
  const detail = useCloudNode(workspaceId, node.id);
  const home = useCloudHome(workspaceId).data;
  const links = home?.links === true;
  const people = useCloudPeople(workspaceId);
  const create = useCreateCloudShare(workspaceId);
  const update = useUpdateCloudShare(workspaceId);
  const remove = useRemoveCloudShare(workspaceId);
  const clipboard = useCopyToClipboard();
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<CloudShareRole>('view');
  const [shownLink, setShownLink] = useState(false);
  // The names under the field: shown while it has the focus, gone on Escape or a pick.
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const closePicker = () => setPickerOpen(false);

  const shares = detail.data?.shares ?? [];
  const link = shares.find((share) => share.kind === 'link') ?? null;
  const withPeople = shares.filter((share) => share.kind === 'user');
  const sharedIds = new Set(withPeople.map((share) => share.user?.id));
  const candidates = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (people.data ?? [])
      .filter((person) => person.id !== userId && !sharedIds.has(person.id))
      .filter(
        (person) =>
          !words ||
          person.name.toLowerCase().includes(words) ||
          person.email.toLowerCase().includes(words),
      )
      .slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sharedIds` is rebuilt from `shares` each render
  }, [people.data, query, userId, shares]);

  const failed = (error: Error) => showToast(error.message, 'danger');
  // Listed at once, as every step here; the server's answer follows, a refusal takes it back.
  const share = (person: CloudPerson) => {
    setQuery('');
    closePicker();
    create.mutate(
      {
        nodeId: node.id,
        userId: person.id,
        role,
        shown: {
          id: `new-${person.id}`,
          nodeId: node.id,
          kind: 'user',
          user: person,
          role,
          url: null,
          expiresAt: null,
          opens: 0,
          createdAt: new Date().toISOString(),
          createdBy: person,
        },
      },
      { onError: failed },
    );
  };
  const expiryOf = (value: Expiry) =>
    value === 'never' ? null : new Date(Date.now() + Number(value) * DAY).toISOString();
  // Not copied (no permission, no secure context): the link stays in the dialog to copy by hand.
  const copy = (url: string) =>
    void clipboard.copy(url).then((copied) => {
      if (copied) return;
      setShownLink(true);
      showToast(t('Der Link ließ sich nicht kopieren'), 'danger');
    });
  const openLink = () =>
    create.mutate(
      { nodeId: node.id, link: true, expiresAt: null },
      { onSuccess: (made) => made.url && copy(made.url), onError: failed },
    );

  const area = detail.data?.area ?? null;
  const audience = detail.data?.audience;
  const subtitle = [
    area
      ? t('Bereich {{name}}', { name: area.name })
      : node.areaId === null && node.owner.id === userId
        ? ownAreaName(home)
        : null,
    node.kind === 'folder' ? t('Ordner') : FILE_KINDS[node.fileType ?? 'other'].label,
  ]
    .filter(Boolean)
    .join(' | ');

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {/* `min-w-0`: a long name is cut, it does not widen the dialog (as `DestinationDialog`). */}
      <DialogHeader className="min-w-0">
        <DialogTitle>{t('Teilen')}</DialogTitle>
        <DialogDescription>
          <div className="flex">
            <FileName node={node} />
          </div>
          {subtitle}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5">
        {/* React Aria's Autocomplete around the field and its names (as `PeoplePicker`): ↑ ↓ move
          the pick while the focus stays in the field, ↵ takes it; Escape or leaving the field
          closes the names first. */}
        <div ref={pickerRef}>
          <Autocomplete
            inputValue={query}
            onInputChange={(text) => {
              setQuery(text);
              setPickerOpen(true);
            }}
          >
            <TextField aria-label={t('Person aus dem Workspace')}>
              <InputGroup>
                <InputGroupAddon>
                  <UserPlusIcon />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder={t('Name oder E-Mail')}
                  autoFocus
                  autoComplete="off"
                  onFocus={() => setPickerOpen(true)}
                  // Only when the focus leaves it: a name moved to (↑ ↓, hover) blurs it virtually.
                  onBlur={(event) => {
                    if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget)
                      closePicker();
                  }}
                  onKeyDownCapture={(event) => {
                    if (event.key === 'Escape' && pickerOpen && candidates.length > 0) {
                      // The names go; the dialog stays.
                      event.preventDefault();
                      event.stopPropagation();
                      closePicker();
                    }
                  }}
                  onKeyDown={(event) => {
                    // Moved to one (↑ ↓, or typed): the Autocomplete took it already.
                    if (event.key !== 'Enter' || event.defaultPrevented) return;
                    const first = candidates[0];
                    // Only for a name typed: Enter in the empty field shares with nobody.
                    if (first && query.trim()) {
                      event.preventDefault();
                      share(first);
                    }
                  }}
                />
                <InputGroupAddon align="inline-end">
                  {/* Not one of the Autocomplete's: its list is its own. */}
                  <Provider
                    values={[
                      [FieldInputContext, null],
                      [SelectableCollectionContext, null],
                    ]}
                  >
                    <Select
                      aria-label={t('Was die Person darf')}
                      value={role}
                      onChange={(key) => setRole(key as typeof role)}
                    >
                      <SelectTrigger size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {ROLES.map((option) => (
                            <SelectItem key={option.value} id={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Provider>
                </InputGroupAddon>
              </InputGroup>
            </TextField>
            {/* shadcn's popover under the field, as a combobox's (the focus stays in the field). */}
            <Popover
              triggerRef={pickerRef}
              isOpen={pickerOpen && candidates.length > 0}
              isNonModal
              placement="bottom start"
            >
              <ListBox
                aria-label={t('Personen')}
                items={candidates}
                shouldFocusOnHover
                onAction={(key) => {
                  const person = candidates.find((each) => each.id === key);
                  if (person) share(person);
                }}
                className="max-h-64"
              >
                {(person) => (
                  <ListBoxItem id={person.id} textValue={person.name}>
                    <UserAvatar author={person} size="sm" />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="truncate">{person.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{person.email}</span>
                    </span>
                  </ListBoxItem>
                )}
              </ListBox>
            </Popover>
          </Autocomplete>
        </div>

        <section aria-label={t('Zugriff')} className="flex flex-col gap-1">
          <h3 className="pb-1 text-xs font-medium text-muted-foreground">{t('Zugriff')}</h3>
          <Row
            leading={<UserAvatar author={node.owner} size="default" />}
            title={node.owner.id === userId ? t('Du') : node.owner.name}
            subtitle={
              node.kind === 'folder' ? t('Hat den Ordner angelegt') : t('Hat die Datei angelegt')
            }
            trailing={
              node.owner.id === userId ? (
                <span className="pr-2 text-sm text-muted-foreground">{t('Gehört dir')}</span>
              ) : null
            }
          />
          {area && audience && (
            <Row
              leading={<AreaMark area={area} size="head" />}
              title={t('Bereich {{name}}', { name: area.name })}
              subtitle={`${audience.kind === 'workspace' ? t('Alle im Workspace | ') : ''}${pluralize(audience.count, t('Person'), t('Personen'))}`}
              trailing={
                <span className="pr-2 text-sm text-muted-foreground">
                  {t('Nach Rolle im Workspace')}
                </span>
              }
            />
          )}
          {withPeople.map((each) => (
            <PersonShare
              key={each.id}
              share={each}
              onRole={(next) => update.mutate({ id: each.id, role: next }, { onError: failed })}
              onRemove={() => remove.mutate(each.id, { onError: failed })}
            />
          ))}
        </section>

        {/* People outside: a link to look and load – only where the instance offers links. */}
        {links && (
          <section
            aria-label={t('Link')}
            className="flex flex-col gap-3 border-t border-border pt-4"
          >
            {/* Not known yet is not „no link“: nothing to create before it is. */}
            {detail.isPending ? (
              <Skeleton aria-hidden className="h-(--row-height)" />
            ) : detail.isLoadingError ? (
              <p className="flex min-h-(--row-height) items-center justify-between gap-3 text-sm text-muted-foreground">
                <span className="min-w-0">{detail.error.message}</span>
                <InlineButton onPress={() => void detail.refetch()} className="shrink-0">
                  {t('Erneut versuchen')}
                </InlineButton>
              </p>
            ) : (
              <div className="flex items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  {link ? (
                    <GlobeIcon className="size-4 shrink-0" />
                  ) : (
                    <LockSimpleIcon className="size-4 shrink-0" />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium text-foreground">
                    {link ? t('Jede Person mit dem Link') : t('Nur geteilte Personen')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {link
                      ? t('Kann ansehen und herunterladen | {{amount}}{{value}}', {
                          amount: pluralize(link.opens, t('Aufruf'), t('Aufrufe')),
                          value: link.expiresAt
                            ? t(' | bis {{day}}', { day: formatDay(link.expiresAt) })
                            : '',
                        })
                      : t('Ein Link öffnet es auch Personen außerhalb des Workspace.')}
                  </span>
                </div>
                {link?.url ? (
                  <Button variant="secondary" onPress={() => link.url && copy(link.url)}>
                    <LinkSimpleIcon data-icon="inline-start" />
                    {clipboard.state === 'copied' ? t('Kopiert') : t('Link kopieren')}
                  </Button>
                ) : (
                  <Button variant="secondary" isDisabled={create.isPending} onPress={openLink}>
                    {t('Link erstellen')}
                    <LinkSimpleIcon data-icon="inline-end" />
                  </Button>
                )}
              </div>
            )}
            {link?.url && shownLink && (
              <div className="pl-11">
                <Input
                  aria-label={t('Link')}
                  readOnly
                  value={link.url}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </div>
            )}
            {link && (
              <div className="flex items-center justify-between gap-2 pl-11">
                <Select
                  aria-label={t('Wie lange der Link gilt')}
                  value={link.expiresAt ? 'kept' : 'never'}
                  onChange={(key) => {
                    const value = key as Expiry | 'kept';
                    if (value !== 'kept') {
                      update.mutate(
                        { id: link.id, expiresAt: expiryOf(value) },
                        { onError: failed },
                      );
                    }
                  }}
                >
                  <SelectTrigger size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {EXPIRIES.map((option) => (
                        <SelectItem key={option.value} id={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                      {link.expiresAt && (
                        <SelectItem id="kept">
                          {t('Läuft am {{day}} ab', { day: formatDay(link.expiresAt) })}
                        </SelectItem>
                      )}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Button variant="ghost" onPress={() => remove.mutate(link.id, { onError: failed })}>
                  <LinkBreakIcon data-icon="inline-start" />
                  {t('Link entfernen')}
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="secondary" onPress={onClose}>
          {t('Fertig')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

function Row({
  leading,
  title,
  subtitle,
  trailing,
}: {
  leading: React.ReactNode;
  title: string;
  subtitle: string;
  trailing: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      <span className="flex w-8 shrink-0 justify-center">{leading}</span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-foreground">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
      </div>
      {trailing}
    </div>
  );
}

function PersonShare({
  share,
  onRole,
  onRemove,
}: {
  share: CloudShare;
  onRole: (role: CloudShareRole) => void;
  onRemove: () => void;
}) {
  if (!share.user) return null;
  return (
    <Row
      leading={<UserAvatar author={share.user} size="default" />}
      title={share.user.name}
      subtitle={share.user.email}
      trailing={
        <span className="flex items-center gap-1">
          <Select
            aria-label={t('Was {{name}} darf', { name: share.user.name })}
            value={share.role}
            onChange={(key) => onRole(key as typeof share.role)}
          >
            <SelectTrigger size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {ROLES.map((option) => (
                  <SelectItem key={option.value} id={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button
            aria-label={t('Freigabe für {{name}} entfernen', { name: share.user.name })}
            size="icon-sm"
            onPress={onRemove}
            variant="ghost"
            title={t('Freigabe für {{name}} entfernen', { name: share.user.name })}
          >
            <XIcon />
          </Button>
        </span>
      }
    />
  );
}
