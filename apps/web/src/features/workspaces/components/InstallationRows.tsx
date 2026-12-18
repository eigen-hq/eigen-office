import { useState, type FormEvent } from 'react';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { Button } from '@/components/ui/button';
import { SidebarMenuAction, SidebarMenuButton } from '@/components/ui/sidebar';
import { Icon } from '@/components/icon';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';

/**
 * The workspace menu's other workspaces (`WorkspaceMenu`): each another Eigen Office, by its
 * address – a click goes there (`useInstallations`). „Workspace beitreten …“ is typed into where it
 * stood: an address or a link to it, and one is there; „Entfernen“ takes one off the list
 * (the installation stays).
 */
export function InstallationRows({
  close,
  joining = false,
  bar = false,
}: {
  close: () => void;
  /** Opened for „Workspace beitreten“ (a folded side bar's „+“): its field at once. */
  joining?: boolean;
  /** At a side bar's foot: the bar's own rows (`SidebarMenuButton`, its action at the end). */
  bar?: boolean;
}) {
  const { others, join, remove, goTo } = useInstallations();
  const [typing, setTyping] = useState(joining);
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);

  const stop = () => {
    setTyping(false);
    setTyped('');
    setWrong(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (join(typed)) {
      stop();
      close();
    } else setWrong(true);
  };

  return (
    <>
      {others.map((origin) => {
        const host = installationHost(origin);
        const go = () => {
          close();
          goTo(origin);
        };
        const removeProps = {
          'aria-label': `${host} entfernen`,
          title: `${host} entfernen`,
          onPress: () => remove(origin),
        };
        return bar ? (
          // A row of the bar with its action at the end (shadcn's menu item).
          <div key={origin} className="group/menu-item relative">
            <SidebarMenuButton title={`Zu ${host} wechseln`} onPress={go}>
              <Icon name="public" />
              <span>{host}</span>
            </SidebarMenuButton>
            <SidebarMenuAction {...removeProps}>
              <Icon name="close" />
            </SidebarMenuAction>
          </div>
        ) : (
          // As an account's row: its own button at the end – here „Entfernen“.
          <div key={origin} className="flex items-center gap-1">
            <Button
              variant="ghost"
              title={`Zu ${host} wechseln`}
              onPress={go}
              className="min-w-0 flex-1 justify-start"
            >
              <Icon name="public" />
              <span className="truncate">{host}</span>
            </Button>
            <Button variant="ghost" size="icon-sm" {...removeProps}>
              <Icon name="close" />
            </Button>
          </div>
        );
      })}
      {typing ? (
        <form onSubmit={submit} className="flex items-start gap-2">
          <TextField
            aria-label="Adresse"
            value={typed}
            onChange={(text) => {
              setTyped(text);
              setWrong(false);
            }}
            isInvalid={wrong}
            className="min-w-0 flex-1"
          >
            <Input
              placeholder="office.firma.de"
              inputMode="url"
              autoComplete="url"
              autoFocus
              onKeyDown={(event) => {
                // Esc ends the typing, not the whole panel.
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                stop();
              }}
            />
            <FieldError>{wrong ? 'Keine gültige Adresse.' : null}</FieldError>
          </TextField>
          <Button type="submit" isDisabled={!typed.trim()}>
            Beitreten
          </Button>
        </form>
      ) : bar ? (
        <SidebarMenuButton onPress={() => setTyping(true)}>
          <Icon name="add" />
          <span>Workspace beitreten …</span>
        </SidebarMenuButton>
      ) : (
        <Button variant="ghost" onPress={() => setTyping(true)} className="w-full justify-start">
          <Icon name="add" />
          Workspace beitreten …
        </Button>
      )}
    </>
  );
}
