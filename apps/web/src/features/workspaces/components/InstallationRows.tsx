import { useState, type FormEvent } from 'react';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { Button } from '@/components/ui/button';
import { SidebarMenuAction, SidebarMenuButton } from '@/components/ui/sidebar';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { GlobeIcon, PlusIcon, XIcon } from '@phosphor-icons/react';

/**
 * The workspace menu's other workspaces (`WorkspacePanel`): each another Eigen Office, by its
 * address – a click goes there (`useInstallations`). „Workspace beitreten …“ is typed into where it
 * stood: an address or a link to it, and one is there; „Entfernen“ takes one off the list
 * (the installation stays).
 */
export function InstallationRows({ close }: { close: () => void }) {
  const { others, join, remove, goTo } = useInstallations();
  const [typing, setTyping] = useState(false);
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
        return (
          // A row with its action at the end (shadcn's menu item).
          <div key={origin} className="group/menu-item relative">
            <SidebarMenuButton title={`Zu ${host} wechseln`} onPress={go}>
              <GlobeIcon />
              <span>{host}</span>
            </SidebarMenuButton>
            <SidebarMenuAction {...removeProps}>
              <XIcon />
            </SidebarMenuAction>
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
      ) : (
        <SidebarMenuButton onPress={() => setTyping(true)}>
          <PlusIcon />
          <span>Workspace beitreten …</span>
        </SidebarMenuButton>
      )}
    </>
  );
}
