import { useState, useId } from 'react';
import {
  CALL_MODELS,
  DEFAULT_AI_NAME,
  INTEGRATION_KIND_LABELS,
  INTEGRATION_KINDS,
  isSpeechKind,
  MAX_AI_NAME_LENGTH,
  PLATFORM_NAME,
  PRODUCT_NAME,
  PROVIDER_LABELS,
  updateWorkspaceAiInputSchema,
  type CallModel,
  type IntegrationArea,
  type IntegrationKind,
  type Integrations,
} from '@slider/shared';
import { useIntegrations, useUpdateWorkspaceAi } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Icon } from '@/components/icon';
import { AppModelsOverview } from './components/AppModels';
import { AI_MODEL_ROLES } from './lib/ai-models';
import { InstanceRow } from './components/InstanceRow';
import { KeyForm } from './components/KeyForm';
import { KeyRow } from './components/KeyRow';
import { WorkspaceRules } from './components/WorkspaceRules';
import {
  AI_NAME_SECTION,
  CALL_NOTES_SECTION,
  describeInherited,
  INTEGRATION_GROUPS,
  KINDS,
  type IntegrationGroup,
} from './lib/providers';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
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
import { LoadingState } from '@/components/loading-state';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';

/** Kinds that work without a key of their own – the form does not open by itself for them. */
const OPTIONAL: ReadonlySet<IntegrationKind> = new Set(['voice', 'live']);

/**
 * The integrations – a workspace's name for its AI first, then the AI's model, speech to text, photos – of a workspace, or of the instance
 * (`workspaceId` `null`). The instance stores keys for every workspace and sets per kind a rule –
 * for all workspaces, and for single ones apart: own keys or not, and what of its key they take
 * over. A workspace sees what the instance gives it, and stores its own where it may. Admins only
 * (workspace: its admins; instance: the instance admin). `group`: only that part – the AI, what is
 * spoken, what is pictured; without one, all of it on one page (the setup).
 */
export function IntegrationsPanel({
  workspaceId,
  group,
  onNotify,
}: {
  workspaceId: string | null;
  group?: IntegrationGroup;
  onNotify: ShowToast;
}) {
  const integrations = useIntegrations(workspaceId);
  if (integrations.isError) return <FieldError>{integrations.error.message}</FieldError>;
  if (!integrations.data) return <LoadingState padding="lg" />;
  const { areas, aiName, callNotes, callModel, platform } = integrations.data;
  const hearsCalls = hearsCallsOf(integrations.data);
  const kinds: readonly IntegrationKind[] = group
    ? INTEGRATION_GROUPS[group].kinds
    : INTEGRATION_KINDS;
  return (
    <>
      {workspaceId && aiName !== null && (!group || group === 'ki') && (
        <Card
          id={AI_NAME_SECTION.id}
          role="region"
          aria-label={AI_NAME_SECTION.title}
          className="scroll-mt-4"
        >
          <CardHeader>
            <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
              <Icon name={AI_NAME_SECTION.icon} size={20} className="text-muted-foreground" />
              {AI_NAME_SECTION.title}
            </CardTitle>
            <CardDescription>So heißt die KI in Kommentaren, Chats und Anrufen.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-(--card-spacing)">
            <NameForm workspaceId={workspaceId} name={aiName} onNotify={onNotify} />
          </CardContent>
        </Card>
      )}
      {workspaceId && callNotes !== null && hearsCalls && (!group || group === 'ki') && (
        <Card
          id={CALL_NOTES_SECTION.id}
          role="region"
          aria-label={CALL_NOTES_SECTION.title}
          className="scroll-mt-4"
        >
          <CardHeader>
            <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
              <Icon name={CALL_NOTES_SECTION.icon} size={20} className="text-muted-foreground" />
              {CALL_NOTES_SECTION.title}
            </CardTitle>
            <CardDescription>
              In jedem Anruf in einer Unterhaltung schreibt ein Agent mit und antwortet, wenn man
              ihn anspricht. Danach stehen Notizen, Beschlüsse und Aufgaben beim Anruf. Er braucht
              einen Key für Live-Mitschrift (Sprache) und einen für die KI.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-(--card-spacing)">
            <CallNotesToggle workspaceId={workspaceId} on={callNotes} onNotify={onNotify} />
            {callModel !== null && (
              <CallModelSelect workspaceId={workspaceId} model={callModel} onNotify={onNotify} />
            )}
          </CardContent>
        </Card>
      )}
      {kinds.map((kind) =>
        platform ? (
          <PlatformArea key={kind} area={areas[kind]} instance={workspaceId === null} />
        ) : (
          <AreaSection
            key={kind}
            workspaceId={workspaceId}
            area={areas[kind]}
            onNotify={onNotify}
          />
        ),
      )}
    </>
  );
}

/** Notes in calls need the spoken words: in a cell only once the platform gives speech. */
export const hearsCallsOf = ({ platform, areas }: Integrations) =>
  !platform || Boolean(areas.speech.inherited ?? areas.live.inherited);

/** What the platform has not given yet, per kind. */
const NOT_ON_PLATFORM: Record<IntegrationKind, string> = {
  ai: `Die Plattform gibt ${PRODUCT_NAME} noch kein Modell.`,
  speech: `Die ${PLATFORM_NAME} gibt dieser Zelle noch kein Sprachmodell.`,
  voice: 'Die Plattform liefert das noch nicht – bis dahin gibt es kein Sprechen mit der KI.',
  live: 'Die Plattform liefert das noch nicht – das Gesprochene erscheint nicht live.',
  photos: 'Den Key für Unsplash oder Pexels trägt der Admin in der Konsole der Plattform ein.',
  images: 'Den Key dafür trägt der Admin in der Konsole der Plattform ein.',
};

/**
 * One kind on eigen-platform: it keeps every key, so nothing is stored or picked here – only
 * whether the platform gives it.
 */
function PlatformArea({ area, instance }: { area: IntegrationArea; instance: boolean }) {
  const { kind } = area;
  const given = instance
    ? (area.keys.find((key) => key.active) ?? null)
    : area.inherited && { provider: area.inherited.provider };
  return (
    <Card
      id={`integration-${kind}`}
      role="region"
      aria-label={INTEGRATION_KIND_LABELS[kind]}
      className="scroll-mt-4"
    >
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name={KINDS[kind].icon} size={20} className="text-muted-foreground" />
          {INTEGRATION_KIND_LABELS[kind]}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {given ? (
          <Alert>
            <AlertTitle>{`Kommt von der ${PLATFORM_NAME}`}</AlertTitle>
            <AlertDescription>
              {kind === 'ai'
                ? `Welches Modell für Agenten und Chats, für große und für schnelle Aufträge läuft, wählt der Admin in der ${PLATFORM_NAME} auf der Seite von ${PRODUCT_NAME} – ebenso das Limit.`
                : isSpeechKind(kind)
                  ? `Läuft auf dem Sprachmodell der Zelle, über die ${PLATFORM_NAME}.`
                  : `${PROVIDER_LABELS[given.provider]} – den Key verwaltet der Admin in der Konsole der Plattform.`}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <AlertTitle>Gibt es in dieser Zelle noch nicht</AlertTitle>
            <AlertDescription>{NOT_ON_PLATFORM[kind]}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

/** One kind: what applies, the keys stored here, a new one – for the instance, its rules. */
function AreaSection({
  workspaceId,
  area,
  onNotify,
}: {
  workspaceId: string | null;
  area: IntegrationArea;
  onNotify: ShowToast;
}) {
  const [adding, setAdding] = useState(false);
  const { kind, keys, inherited, rule } = area;
  const instance = workspaceId === null;
  // A workspace the instance lets store no keys of its own only sees what applies.
  const editable = instance || rule.ownKeys;
  const anyActive = keys.some((key) => key.active);
  const fallback = inherited ? describeInherited(inherited) : null;

  return (
    <Card
      id={`integration-${kind}`}
      role="region"
      aria-label={INTEGRATION_KIND_LABELS[kind]}
      className="scroll-mt-4"
    >
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name={KINDS[kind].icon} size={20} className="text-muted-foreground" />
          {INTEGRATION_KIND_LABELS[kind]}
        </CardTitle>
        <CardDescription>{instance ? KINDS[kind].instance : KINDS[kind].workspace}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        <div className="flex flex-col gap-4">
          {kind === 'ai' && <AppModelsOverview />}
          <Applies area={area} instance={instance} anyActive={anyActive} />
          {KINDS[kind].models && ((editable && keys.length > 0) || inherited) && (
            <p className="flex gap-1.5 text-xs text-fg-subtle">
              <Icon name="info" size={14} className="mt-px shrink-0" />
              {KINDS[kind].models}
            </p>
          )}
          {((editable && keys.length > 0) || inherited) && (
            <ul className="flex flex-col divide-y divide-hairline">
              {inherited && workspaceId && (
                <InstanceRow
                  workspaceId={workspaceId}
                  kind={kind}
                  inherited={inherited}
                  activeKeyId={editable ? (keys.find((key) => key.active)?.id ?? null) : null}
                  choosable={editable && keys.length > 0}
                  pickModel={!instance && rule.inherit === 'key'}
                />
              )}
              {editable &&
                keys.map((key) => (
                  <KeyRow
                    key={key.id}
                    workspaceId={workspaceId}
                    apiKey={key}
                    fallback={fallback}
                    onNotify={onNotify}
                  />
                ))}
            </ul>
          )}
          {!instance && !rule.ownKeys && inherited && (
            <p className="flex items-center gap-1.5 text-xs text-fg-subtle">
              <Icon name="lock" size={14} />
              Eigene Keys erlaubt hier nur der Instanz-Admin.
            </p>
          )}
          {editable &&
            (adding || (keys.length === 0 && !inherited && !OPTIONAL.has(kind)) ? (
              <KeyForm
                workspaceId={workspaceId}
                kind={kind}
                onDone={() => setAdding(false)}
                onCancel={
                  keys.length > 0 || inherited || OPTIONAL.has(kind)
                    ? () => setAdding(false)
                    : undefined
                }
              />
            ) : (
              <div>
                <Button size="lg" variant="outline" onPress={() => setAdding(true)}>
                  <Icon name="add" data-icon="inline-start" />
                  {instance || keys.length > 0 || !inherited
                    ? 'Key hinzufügen'
                    : 'Eigenen Key hinzufügen'}
                </Button>
              </div>
            ))}
          {instance && (
            <WorkspaceRules area={area} hasKey={anyActive || !!inherited} onNotify={onNotify} />
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** What applies here, when it does not come from a key of this place – or no key is active. */
function Applies({
  area,
  instance,
  anyActive,
}: {
  area: IntegrationArea;
  instance: boolean;
  anyActive: boolean;
}) {
  const { inherited, keys, rule } = area;

  // Speaking to the AI without a key of its own: recordings' speech to text does it.
  if (area.kind === 'voice' && !anyActive && !inherited) {
    return (
      <Alert>
        <AlertTitle>Nimmt „Sprache zu Text“</AlertTitle>
        <AlertDescription>
          {keys.length > 0
            ? 'Kein Key aktiv – bis ihr einen aktiv setzt, schreibt der Key von „Sprache zu Text“ mit.'
            : 'Bis hier ein Key hinterlegt ist, schreibt der Key von „Sprache zu Text“ mit.'}
        </AlertDescription>
      </Alert>
    );
  }

  // The words live without a key: shown after each pause instead.
  if (area.kind === 'live' && !anyActive && !inherited) {
    return (
      <Alert>
        <AlertTitle>Text erst nach jeder Pause</AlertTitle>
        <AlertDescription>
          {keys.length > 0
            ? 'Kein Key aktiv – bis ihr einen aktiv setzt, erscheint das Gesprochene erst nach jeder Pause.'
            : 'Bis hier ein Key hinterlegt ist, erscheint das Gesprochene erst nach jeder Pause.'}
        </AlertDescription>
      </Alert>
    );
  }

  if (instance) {
    // The server's own speech to text is a row of its own; else nothing applies without a key.
    if (!inherited && keys.length > 0 && !anyActive) {
      return (
        <Alert variant="warning">
          <Icon name="warning" />
          <AlertTitle>Kein Key aktiv</AlertTitle>
          <AlertDescription>
            Workspaces ohne eigenen Key haben das nicht, bis ihr einen Key aktiv setzt.
          </AlertDescription>
        </Alert>
      );
    }
    return null;
  }

  // Without own keys the instance's row says the rest.
  if (!rule.ownKeys && !inherited) {
    return (
      <Alert>
        <AlertTitle>Nicht eingerichtet</AlertTitle>
        <AlertDescription>
          Das richtet der Instanz-Admin ein – bis dahin ist es in diesem Workspace aus.
        </AlertDescription>
      </Alert>
    );
  }
  // The instance's default is a row of its own then, chosen like a key.
  if (!inherited && keys.length > 0 && !anyActive) {
    return (
      <Alert variant="warning">
        <Icon name="warning" />
        <AlertTitle>Kein Key aktiv</AlertTitle>
        <AlertDescription>Das ist aus, bis ihr einen Key aktiv setzt.</AlertDescription>
      </Alert>
    );
  }
  if (!inherited && rule.inherit === 'none' && keys.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        Die {PLATFORM_NAME} stellt dafür keinen Key – hinterlegt einen eigenen.
      </p>
    );
  }
  return null;
}

/** Whether an agent writes along in the workspace's calls – at once, back on a refusal. */
function CallNotesToggle({
  workspaceId,
  on: saved,
  onNotify,
}: {
  workspaceId: string;
  on: boolean;
  onNotify: ShowToast;
}) {
  const switchId = useId();
  const [on, setOn] = useState(saved);
  const update = useUpdateWorkspaceAi(workspaceId);
  return (
    <Field orientation="horizontal">
      <Icon name="autoAwesome" size={20} className="shrink-0 text-muted-foreground" />
      <FieldContent>
        <FieldLabel htmlFor={switchId}>Ein Agent schreibt in Anrufen mit</FieldLabel>
        <FieldDescription id={`${switchId}-description`}>
          Alle im Anruf sehen es an einem Zeichen. Gilt ab dem nächsten Anruf.
        </FieldDescription>
      </FieldContent>
      <Switch
        id={switchId}
        isSelected={on}
        onChange={(next) => {
          setOn(next);
          update.mutate(
            { callNotes: next },
            {
              onError: (error) => {
                setOn(!next);
                onNotify(error.message, 'danger');
              },
            },
          );
        }}
        aria-describedby={`${switchId}-description`}
      />
    </Field>
  );
}

/**
 * Which of the key's three models the agent in a call thinks on where it looks something up or
 * works – at once, back on a refusal. The quick voice that answers at once stays as it is.
 */
function CallModelSelect({
  workspaceId,
  model: saved,
  onNotify,
}: {
  workspaceId: string;
  model: CallModel;
  onNotify: ShowToast;
}) {
  const [model, setModel] = useState(saved);
  const update = useUpdateWorkspaceAi(workspaceId);
  return (
    <div className="mt-4 flex flex-col gap-1.5">
      <label htmlFor="call-model" id="call-model-label" className="text-sm font-medium text-fg">
        Der Agent im Anruf denkt mit
      </label>
      <Select
        aria-labelledby="call-model-label"
        className="sm:max-w-sm"
        value={model}
        onChange={(key) => {
          const next = key as typeof model;
          const before = model;
          setModel(next);
          update.mutate(
            { callModel: next },
            {
              onError: (error) => {
                setModel(before);
                onNotify(error.message, 'danger');
              },
            },
          );
        }}
      >
        <SelectTrigger id="call-model" size="lg">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {CALL_MODELS.map((value) => (
              <SelectItem key={value} id={value}>
                {`Modell für ${AI_MODEL_ROLES[value].label}${value === 'review' ? ' (Standard)' : ''}`}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <span className="text-xs text-fg-subtle">
        Schaut nach, was er nicht sicher weiß – in Dateien, Mails, Terminen und im Web – und
        arbeitet mit allen Werkzeugen. Die Stimme, die sofort antwortet, bleibt dieselbe.
      </span>
    </div>
  );
}

/** What the AI is called in comments and beside the people in a deck; empty gives back `KI`. */
function NameForm({
  workspaceId,
  name: saved,
  onNotify,
}: {
  workspaceId: string;
  name: string;
  onNotify: ShowToast;
}) {
  const [name, setName] = useState(saved);
  const update = useUpdateWorkspaceAi(workspaceId);
  const parsed = updateWorkspaceAiInputSchema.safeParse({ name });
  const changed = parsed.success && (parsed.data.name || DEFAULT_AI_NAME) !== saved;

  return (
    <form
      noValidate
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed) return;
        update.mutate(parsed.data, {
          onSuccess: (integrations) => setName(integrations.aiName ?? DEFAULT_AI_NAME),
          onError: (error) => onNotify(error.message, 'danger'),
        });
      }}
    >
      <TextField
        value={name}
        onChange={setName}
        isInvalid={!parsed.success}
        className="min-w-0 flex-1"
      >
        <Label>Name</Label>
        <Input maxLength={MAX_AI_NAME_LENGTH} placeholder={DEFAULT_AI_NAME} />
        <FieldError>{parsed.success ? null : parsed.error.issues[0]?.message}</FieldError>
      </TextField>
      <Button
        type="submit"
        size="lg"
        isDisabled={!changed}
        isPending={update.isPending}
        className="sm:mt-[22px]"
      >
        {update.isPending && <Spinner data-icon="inline-start" />}
        Speichern
      </Button>
    </form>
  );
}
