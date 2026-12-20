import { Fragment, useState } from 'react';
import {
  createAppTokenInputSchema,
  MAX_APP_NAME,
  PRODUCT_NAME,
  type AppConnection,
  type CreatedAppToken,
} from '@slider/shared';
import { useAppConnections, useCreateAppToken, useRemoveAppConnection } from '@/lib/api';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/lib/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { ActionMenu } from '@/components/action-menu';
import { Spinner } from '@/components/ui/spinner';
import { Empty } from '@/components/ui/empty';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertAction } from '@/components/ui/alert';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent,
} from '@/components/ui/card';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
  ItemSeparator,
} from '@/components/ui/item';
import {
  CheckCircleIcon,
  CopyIcon,
  KeyIcon,
  LinkSimpleIcon,
  SparkleIcon,
  TrashIcon,
  XIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/*
 * „KI-Apps“ on `/konto`: Claude, ChatGPT, Claude Code … reach Office over MCP with the person's
 * rights. The address to give them, how to add it, the apps let in („Entfernen“ ends their
 * access) and „Token erstellen“ for apps that take a token instead of signing in.
 */

const COPY_LABELS = { idle: 'Kopieren', copied: 'Kopiert', failed: 'Nicht kopiert' } as const;

/** A read-only line to copy: the MCP address, a token, a command. */
function CopyField({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon?: PhosphorIcon;
}) {
  const { state, copy } = useCopyToClipboard();
  return (
    <div className="flex gap-2">
      <InputGroup className="min-w-0 flex-1">
        {Icon && (
          <InputGroupAddon>
            <Icon />
          </InputGroupAddon>
        )}
        <InputGroupInput
          aria-label={label}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
      </InputGroup>
      <Button
        size="lg"
        variant="outline"
        aria-label={`${label}: ${COPY_LABELS[state]}`}
        onPress={() => void copy(value)}
      >
        <CopyIcon data-icon="inline-start" />
        <span className="max-sm:hidden">{COPY_LABELS[state]}</span>
      </Button>
    </div>
  );
}

export function AppConnectionsSection({ onNotify }: { onNotify: ShowToast }) {
  const connections = useAppConnections();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedAppToken | null>(null);
  const [removing, setRemoving] = useState<AppConnection | null>(null);
  const data = connections.data;

  return (
    <Card id="ki-apps" role="region" aria-label="KI-Apps" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          KI-Apps
        </CardTitle>
        <CardDescription>
          Claude, ChatGPT und andere KI-Apps handeln mit deinen Rechten: Sie lesen, ändern und
          löschen Dateien und Dokumente, teilen sie und ändern, wer sie sehen darf. Sie verbinden
          sich über MCP.
        </CardDescription>
        <CardAction>
          <Button variant="outline" onPress={() => setCreating(true)}>
            <KeyIcon data-icon="inline-start" />
            Token erstellen
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {connections.isPending ? (
          <Empty aria-busy>
            <Spinner />
          </Empty>
        ) : connections.isError ? (
          <FieldError>{connections.error.message}</FieldError>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <h3 className="text-xs text-muted-foreground">Adresse für KI-Apps</h3>
              <CopyField label="MCP-Adresse" icon={LinkSimpleIcon} value={data!.mcpUrl} />
              <McpSteps mcpUrl={data!.mcpUrl} oauth={data!.oauth} />
            </div>

            {created && (
              <CreatedToken
                created={created}
                mcpUrl={data!.mcpUrl}
                onDismiss={() => setCreated(null)}
              />
            )}

            <div className="flex flex-col gap-2">
              <h3 className="text-xs text-muted-foreground">Verbunden</h3>
              {data!.connections.length === 0 ? (
                <Alert>
                  <AlertDescription>Noch keine KI-App verbunden.</AlertDescription>
                </Alert>
              ) : (
                <ItemGroup>
                  {data!.connections.map((connection, index) => (
                    <Fragment key={connection.id}>
                      {index > 0 && <ItemSeparator />}
                      <ConnectionRow
                        connection={connection}
                        onRemove={() => setRemoving(connection)}
                      />
                    </Fragment>
                  ))}
                </ItemGroup>
              )}
            </div>
          </>
        )}
        {creating && (
          <CreateTokenDialog
            onClose={() => setCreating(false)}
            onCreated={(token) => {
              setCreating(false);
              setCreated(token);
            }}
          />
        )}
        {removing && (
          <RemoveDialog
            connection={removing}
            onClose={() => setRemoving(null)}
            onNotify={onNotify}
            onRemoved={() => {
              if (created?.connection.id === removing.id) setCreated(null);
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

/**
 * How to add the MCP address to Claude, ChatGPT and Claude Code.
 */
function McpSteps({ mcpUrl, oauth }: { mcpUrl: string; oauth: boolean }) {
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-xs text-muted-foreground">
      {oauth ? (
        <>
          <li>
            <strong className="font-medium text-foreground">Claude und ChatGPT:</strong> in den
            Einstellungen unter „Konnektoren“ einen eigenen Konnektor mit dieser Adresse hinzufügen.
            {PRODUCT_NAME} fragt dann, ob die App darf.
          </li>
          <li>
            <strong className="font-medium text-foreground">Claude Code:</strong>{' '}
            <code className="font-mono">claude mcp add --transport http office {mcpUrl}</code>, dann{' '}
            <code className="font-mono">/mcp</code> zum Anmelden.
          </li>
          <li>Apps ohne Anmeldung bekommen ein Token.</li>
        </>
      ) : (
        <li>
          Erstelle ein Token und gib es der App mit – Claude Code etwa so:{' '}
          <code className="font-mono">
            claude mcp add --transport http office {mcpUrl} --header "Authorization: Bearer …"
          </code>
        </li>
      )}
    </ul>
  );
}

function ConnectionRow({
  connection,
  onRemove,
}: {
  connection: AppConnection;
  onRemove: () => void;
}) {
  return (
    <Item role="listitem" size="sm" className="flex-nowrap">
      <ItemMedia variant="icon">
        {connection.kind === 'token' ? <KeyIcon /> : <SparkleIcon />}
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="max-w-full min-w-0">
          <span className="truncate">{connection.name}</span>
          <Badge variant="secondary">{connection.workspaceName ?? 'Alle Workspaces'}</Badge>
        </ItemTitle>
        <ItemDescription className="line-clamp-none truncate">
          <>
            {connection.kind === 'token' ? 'Token erstellt' : 'Verbunden'}{' '}
            <span title={formatDateTime(connection.createdAt)}>
              {formatRelativeTime(connection.createdAt)}
            </span>
            {' | '}
            {connection.lastUsedAt ? (
              <>
                Zuletzt verwendet{' '}
                <span title={formatDateTime(connection.lastUsedAt)}>
                  {formatRelativeTime(connection.lastUsedAt)}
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
          label={`Aktionen für „${connection.name}“`}
          actions={[
            { label: 'Entfernen', icon: <TrashIcon />, tone: 'danger', onSelect: onRemove },
          ]}
        />
      </ItemActions>
    </Item>
  );
}

/** The token – shown only right after creating it, as an invitation link is. */
function CreatedToken({
  created,
  mcpUrl,
  onDismiss,
}: {
  created: CreatedAppToken;
  mcpUrl: string;
  onDismiss: () => void;
}) {
  return (
    <Alert>
      <CheckCircleIcon />
      <AlertDescription>
        Token „{created.connection.name}“ erstellt.{' '}
        <span className="text-muted-foreground">
          Es wird nur jetzt angezeigt – wer es hat, handelt in deinem Namen.
        </span>
      </AlertDescription>
      <div className="col-span-full mt-2">
        <div className="flex flex-col gap-2">
          <CopyField label="Token" icon={KeyIcon} value={created.token} />
          <CopyField
            label="Befehl für Claude Code"
            value={`claude mcp add --transport http office ${mcpUrl} --header "Authorization: Bearer ${created.token}"`}
          />
        </div>
      </div>
      <AlertAction>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Schließen"
          title="Schließen"
          onPress={onDismiss}
        >
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
}

function CreateTokenDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (created: CreatedAppToken) => void;
}) {
  const [name, setName] = useState('Claude Code');
  const create = useCreateAppToken();
  const parsed = createAppTokenInputSchema.safeParse({
    name,
    workspaceId: null,
  });
  const save = () => {
    if (!parsed.success) return;
    create.mutate(parsed.data, { onSuccess: onCreated });
  };
  return (
    <ConfirmDialog
      onClose={onClose}
      title="Token erstellen"
      description="Für KI-Apps, die sich nicht selbst anmelden. Das Token gilt, bis du es entfernst."
      tone="primary"
      confirmLabel="Erstellen"
      form="create-app-token"
      confirmDisabled={!parsed.success}
      pending={create.isPending}
      error={create.error?.message}
    >
      <form
        id="create-app-token"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <TextField value={name} onChange={setName} isInvalid={!name.trim()}>
          <Label>Name</Label>
          <Input maxLength={MAX_APP_NAME} autoFocus />
          <FieldError>{name.trim() ? null : 'Gib dem Token einen Namen.'}</FieldError>
        </TextField>
      </form>
    </ConfirmDialog>
  );
}

function RemoveDialog({
  connection,
  onClose,
  onNotify,
  onRemoved,
}: {
  connection: AppConnection;
  onClose: () => void;
  onNotify: ShowToast;
  onRemoved: () => void;
}) {
  const remove = useRemoveAppConnection();
  return (
    <ConfirmDialog
      onClose={onClose}
      title={`„${connection.name}“ entfernen?`}
      description="Die App kommt dann nicht mehr an deine Dateien. Was sie angelegt hat, bleibt."
      confirmLabel="Entfernen"
      pending={remove.isPending}
      error={remove.error?.message}
      onConfirm={() =>
        remove.mutate(connection.id, {
          onSuccess: () => {
            onNotify(`„${connection.name}“ entfernt`);
            onRemoved();
            onClose();
          },
        })
      }
    />
  );
}
