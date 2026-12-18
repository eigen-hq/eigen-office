import { useState, type FormEvent } from 'react';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { cn } from '@/lib/utils';

/**
 * The workspace menu's other workspaces (`WorkspaceMenu`): each another Eigen Office, by its
 * address – a click goes there (`useInstallations`). „Workspace beitreten …“ is typed into where it
 * stood: an address or an invitation link, and one is there; „Entfernen“ takes one off the list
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
  /** At a side bar's foot: rows as the bar's (36px, `lg`, its icons' size and tone). */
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
        return (
          // As an account's row: its own button over the right edge – here „Entfernen“.
          <div key={origin} className="group relative">
            <Button
              variant="ghost"
              size={bar ? 'lg' : 'default'}
              title={`Zu ${host} wechseln`}
              onPress={() => {
                close();
                goTo(origin);
              }}
              className={cn('w-full justify-start font-normal pr-10', bar && 'gap-2.5')}
            >
              <Icon name="public" className={cn(bar && 'size-[18px] text-fg-subtle')} />
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate">{host}</span>
              </span>
            </Button>
            <Button
              aria-label={`${host} entfernen`}
              variant="ghost"
              size="icon-sm"
              onPress={() => remove(origin)}
              title={`${host} entfernen`}
              className="text-muted-foreground absolute inset-y-0 right-1 my-auto"
            >
              <Icon name="close" />
            </Button>
          </div>
        );
      })}
      {typing ? (
        <form onSubmit={submit} className="flex items-start gap-2 px-1 py-1">
          <TextField
            aria-label="Adresse oder Einladungslink"
            value={typed}
            onChange={(text) => {
              setTyped(text);
              setWrong(false);
            }}
            isInvalid={wrong}
            className="min-w-0 flex-1"
          >
            <Input
              placeholder="office.firma.de oder Einladungslink"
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
          <Button type="submit" isDisabled={!typed.trim()} size="lg">
            Beitreten
          </Button>
        </form>
      ) : (
        <Button
          variant="ghost"
          size={bar ? 'lg' : 'default'}
          onPress={() => setTyping(true)}
          className={cn('w-full justify-start font-normal', bar && 'gap-2.5')}
        >
          <Icon name="add" className={cn(bar && 'size-[18px] text-fg-subtle')} />
          <span className="flex min-w-0 flex-1 items-center gap-2">Workspace beitreten …</span>
        </Button>
      )}
    </>
  );
}
