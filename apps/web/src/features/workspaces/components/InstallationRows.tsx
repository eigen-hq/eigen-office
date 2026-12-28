import { useState, type FormEvent, type ReactNode } from 'react';
import { installationHost, useInstallations } from '../hooks/useInstallations';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { PanelTool } from '@/components/panel';
import { SETTING_ACTION, SettingAction, useSettingHit } from '@/components/settings';
import { rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { GlobeIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/**
 * The other workspaces, last in the workspace's settings (`useWorkspaceTab`): each another Eigen Office, by its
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
      {others.map((origin) => (
        <Installation
          key={origin}
          host={installationHost(origin)}
          onGo={() => {
            close();
            goTo(origin);
          }}
          onRemove={() => remove(origin)}
        />
      ))}
      {typing ? (
        <form data-setting-row="" onSubmit={submit} className="flex items-start gap-2 pl-1">
          <span className={rowMarkClass}>
            <GlobeIcon className="size-5 text-muted-foreground" />
          </span>
          <TextField
            aria-label={t('Adresse')}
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
            <FieldError>{wrong ? t('Keine gültige Adresse.') : null}</FieldError>
          </TextField>
          <Button type="submit" isDisabled={!typed.trim()}>
            {t('Beitreten')}
          </Button>
        </form>
      ) : (
        <SettingAction words={t('Workspace beitreten')} onPress={() => setTyping(true)}>
          <RowWords mark={<PlusIcon className="size-5 text-muted-foreground" />}>
            {t('Workspace beitreten …')}
          </RowWords>
        </SettingAction>
      )}
    </>
  );
}

/** One of them: the row goes there, the ✕ at its end takes it off the list. */
function Installation({
  host,
  onGo,
  onRemove,
}: {
  host: string;
  onGo: () => void;
  onRemove: () => void;
}) {
  if (!useSettingHit(t('Workspace {{host}}', { host }))) return null;
  return (
    <div data-setting-row="" className="flex items-center gap-1">
      <Button
        variant="ghost"
        title={t('Zu {{host}} wechseln', { host })}
        className={cn(SETTING_ACTION, 'min-w-0 flex-1')}
        onPress={onGo}
      >
        <RowWords mark={<GlobeIcon className="size-5 text-muted-foreground" />}>{host}</RowWords>
      </Button>
      <PanelTool label={t('{{host}} entfernen', { host })} onPress={onRemove}>
        <XIcon />
      </PanelTool>
    </div>
  );
}

/** A mark and words where a `PanelRow` has them, in a row one presses. */
function RowWords({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left">
      <span className={rowMarkClass}>{mark}</span>
      <span className="truncate">{children}</span>
    </span>
  );
}
