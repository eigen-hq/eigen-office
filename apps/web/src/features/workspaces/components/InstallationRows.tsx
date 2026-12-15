import { useState, type FormEvent } from 'react';
import { Button, IconButton, MenuHeading, MenuItem, TextField } from '@/ui';
import { installationHost, useInstallations } from '../hooks/useInstallations';

/**
 * The account menu's „Installationen“: the other Eigen Offices one goes to, by their address – a
 * click goes there (`useInstallations`). One more is typed in where „Installation hinzufügen“
 * stood; „Entfernen“ takes one off the list (the installation stays).
 */
export function InstallationRows({ close }: { close: () => void }) {
  const { others, add, remove, goTo } = useInstallations();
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
    if (add(typed)) stop();
    else setWrong(true);
  };

  return (
    <>
      <MenuHeading>Installationen</MenuHeading>
      {others.map((origin) => {
        const host = installationHost(origin);
        return (
          // As an account's row: its own button over the right edge – here „Entfernen“.
          <div key={origin} className="group relative">
            <MenuItem
              size="md"
              icon="public"
              title={`Zu ${host} wechseln`}
              className="pr-10 group-hover:bg-hover"
              onClick={() => {
                close();
                goTo(origin);
              }}
            >
              <span className="truncate">{host}</span>
            </MenuItem>
            <IconButton
              icon="close"
              label={`${host} entfernen`}
              variant="subtle"
              size="compact"
              className="absolute top-1/2 right-1 -translate-y-1/2"
              onClick={() => remove(origin)}
            />
          </div>
        );
      })}
      {typing ? (
        <form onSubmit={submit} className="flex items-start gap-2 px-1 py-1">
          <TextField
            aria-label="Adresse der Installation"
            placeholder="office.firma.de"
            inputMode="url"
            autoComplete="url"
            autoFocus
            className="min-w-0 flex-1"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setWrong(false);
            }}
            onKeyDown={(event) => {
              // Esc ends the typing, not the whole panel.
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              stop();
            }}
            error={wrong ? 'Das ist keine Adresse mit https.' : null}
          />
          <Button type="submit" disabled={!typed.trim()}>
            Hinzufügen
          </Button>
        </form>
      ) : (
        <MenuItem size="md" icon="add" onClick={() => setTyping(true)}>
          Installation hinzufügen
        </MenuItem>
      )}
    </>
  );
}
