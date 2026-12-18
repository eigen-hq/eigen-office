import { useState, useId } from 'react';
import { updateWorkspaceSsoInputSchema, type Workspace, type WorkspaceSso } from '@slider/shared';
import {
  useDeleteWorkspaceSso,
  useSaveWorkspaceSso,
  useSetWorkspaceSsoRequired,
  useWorkspaceSso,
} from '@/lib/api';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import {
  FieldError,
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { LoadingState } from '@/components/loading-state';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/**
 * Company login (BER-162): admins connect their own OpenID Connect provider for the addresses at
 * the workspace's company domain. Two steps – the provider, then a DNS TXT record proving
 * the domain. Admins only, and only where workspaces can be opened to a domain.
 */
export function SsoSection({
  workspace,
  enabled,
  onNotify,
}: {
  workspace: Workspace;
  /** Joining by domain is on for the instance (`SIGNUP` is not `invite`). */
  enabled: boolean;
  onNotify: ShowToast;
}) {
  const admin = enabled && workspace.role === 'admin';
  const sso = useWorkspaceSso(workspace.id, admin && workspace.joinDomain !== null);
  if (!admin) return null;

  return (
    <Card role="region" aria-label="Firmen-Login (SSO)" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Firmen-Login (SSO)
        </CardTitle>
        <CardDescription>
          Alle mit einer Adresse eurer Firma melden sich über euren eigenen Login-Anbieter an –
          Entra ID, Okta, Keycloak, Google Workspace oder jeder andere mit OpenID Connect.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {!workspace.joinDomain ? (
          <p className="text-body text-fg-subtle">
            Öffne den Workspace zuerst unter „Beitritt per Domain“ für eure Firmen-Domain. Der
            Firmen-Login gilt für die Adressen dort.
          </p>
        ) : sso.data ? (
          <SsoSettings
            key={`${sso.data.issuer}|${sso.data.clientId}`}
            workspaceId={workspace.id}
            sso={sso.data}
            onNotify={onNotify}
          />
        ) : sso.isError ? (
          <FieldError>{sso.error.message}</FieldError>
        ) : (
          <LoadingState padding="sm" />
        )}
      </CardContent>
    </Card>
  );
}

function SsoSettings({
  workspaceId,
  sso,
  onNotify,
}: {
  workspaceId: string;
  sso: WorkspaceSso;
  onNotify: ShowToast;
}) {
  const switchId = useId();
  const [issuer, setIssuer] = useState(sso.issuer ?? '');
  const [clientId, setClientId] = useState(sso.clientId ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const [deleting, setDeleting] = useState(false);
  const save = useSaveWorkspaceSso(workspaceId);
  const remove = useDeleteWorkspaceSso(workspaceId);
  const setRequired = useSetWorkspaceSsoRequired(workspaceId);
  const parsed = updateWorkspaceSsoInputSchema.safeParse({
    issuer,
    clientId,
    clientSecret: clientSecret || undefined,
  });
  const ready = parsed.success && (sso.hasSecret || clientSecret.trim() !== '');

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-xs text-fg-subtle">
        <Badge variant={sso.active ? 'success' : sso.configured ? 'warning' : 'secondary'}>
          {sso.active ? 'Aktiv' : sso.configured ? 'Domain noch nicht bestätigt' : 'Aus'}
        </Badge>
        {sso.active && `Alle mit @${sso.domain} können sich über euren Login-Anbieter anmelden.`}
      </p>

      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready || !parsed.success) return;
          save.mutate(parsed.data, {
            onSuccess: () => {
              setClientSecret('');
              onNotify('Firmen-Login gespeichert');
            },
            onError: (error) => onNotify(error.message, 'danger'),
          });
        }}
      >
        <p className="text-xs text-fg-subtle">
          1. Lege bei eurem Login-Anbieter eine App (Client) vom Typ „vertraulich“ an und trag diese
          Weiterleitungs-URI ein:
        </p>
        <CopyField label="Weiterleitungs-URI (genau so eintragen)" value={sso.redirectUri} />
        <TextField value={issuer} onChange={setIssuer}>
          <Label>Issuer-URL</Label>
          <Input
            placeholder="https://login.firma.de/realms/firma"
            inputMode="url"
            autoComplete="off"
          />
        </TextField>
        <TextField value={clientId} onChange={setClientId}>
          <Label>Client ID</Label>
          <Input autoComplete="off" />
        </TextField>
        <TextField value={clientSecret} onChange={setClientSecret}>
          <Label>Client Secret</Label>
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={sso.hasSecret ? 'Gespeichert – leer lassen, um es zu behalten' : undefined}
          />
        </TextField>
        <div>
          <Button
            type="submit"
            isDisabled={!ready}
            isPending={save.isPending && save.variables !== 'verify'}
            size="lg"
          >
            {save.isPending && save.variables !== 'verify' && <Spinner data-icon="inline-start" />}
            {sso.configured ? 'Speichern' : 'Verbinden'}
          </Button>
        </div>
      </form>

      {sso.dnsRecord && (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-fg-subtle">
            2. Bestätige, dass @{sso.domain} euch gehört: Lege bei eurem DNS-Anbieter diesen
            TXT-Eintrag an und prüfe ihn dann.
          </p>
          <CopyField label="Name" value={sso.dnsRecord.name} />
          <CopyField label="Wert" value={sso.dnsRecord.value} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant={sso.verified ? 'outline' : 'default'}
              isPending={save.isPending && save.variables === 'verify'}
              onPress={() =>
                save.mutate('verify', {
                  onSuccess: () => onNotify('Domain bestätigt'),
                  onError: (error) => onNotify(error.message, 'danger'),
                })
              }
              size="lg"
            >
              {save.isPending && save.variables === 'verify' ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Icon name="check" data-icon="inline-start" />
              )}
              {sso.verified ? 'Erneut prüfen' : 'Prüfen'}
            </Button>
            <Button variant="ghost" onPress={() => setDeleting(true)} size="lg">
              <Icon name="delete" data-icon="inline-start" />
              Firmen-Login entfernen
            </Button>
          </div>
        </div>
      )}

      {sso.configured && (
        <Field orientation="horizontal" data-disabled={!sso.active && !sso.required}>
          <FieldContent>
            <FieldLabel htmlFor={switchId}>Nur Firmen-Login</FieldLabel>
            <FieldDescription id={`${switchId}-description`}>
              {sso.active
                ? `Alle mit @${sso.domain} melden sich nur noch über euren Login-Anbieter an – nicht per E-Mail-Link, Google, Microsoft oder Passkey. Wer schon angemeldet ist, bleibt es.`
                : 'Geht, sobald der Firmen-Login aktiv ist.'}
            </FieldDescription>
          </FieldContent>
          <Switch
            id={switchId}
            isSelected={sso.required}
            onChange={(required) =>
              setRequired.mutate(required, {
                onError: (error) => onNotify(error.message, 'danger'),
              })
            }
            // Off always works; on only while the login is active.
            isDisabled={!sso.active && !sso.required}
            aria-describedby={`${switchId}-description`}
          />
        </Field>
      )}

      <ConfirmDialog
        open={deleting}
        onClose={() => {
          setDeleting(false);
          // Resetting a running call would drop its success toast or error.
          if (!remove.isPending) remove.reset();
        }}
        title="Firmen-Login entfernen?"
        description="Wer sich bisher nur darüber angemeldet hat, braucht danach einen anderen Anmeldeweg."
        confirmLabel="Entfernen"
        confirmIcon="delete"
        pending={remove.isPending}
        // In the dialog: a toast would sit behind its backdrop.
        error={remove.error?.message}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              setDeleting(false);
              onNotify('Firmen-Login entfernt');
            },
          })
        }
      />
    </div>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const { state, copy } = useCopyToClipboard();
  return (
    <TextField value={value} isReadOnly>
      <Label>{label}</Label>
      <InputGroup>
        <InputGroupInput onFocus={(event) => event.currentTarget.select()} />
        <InputGroupAddon align="inline-end">
          <InlineButton size="xs" onPress={() => void copy(value)}>
            <Icon
              name={state === 'copied' ? 'check' : 'contentCopy'}
              size={16}
              data-icon="inline-start"
            />
            {state === 'copied' ? 'Kopiert' : 'Kopieren'}
          </InlineButton>
        </InputGroupAddon>
      </InputGroup>
    </TextField>
  );
}
