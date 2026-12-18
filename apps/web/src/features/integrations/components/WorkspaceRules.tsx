import { useState, type ReactNode } from 'react';
import {
  PLATFORM_NAME,
  defaultQuickModel,
  type IntegrationArea,
  type IntegrationKey,
  type IntegrationKind,
  type IntegrationRule,
} from '@slider/shared';
import { useInstanceWorkspaces, useIntegrationModels, useSetIntegrationPolicy } from '@/lib/api';
import { SegmentedControl } from '@/components/segmented-control';
import { CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Icon } from '@/components/icon';
import { AI_MODEL_ROLES } from '../lib/ai-models';
import { RoleModelSelect } from './RoleModelSelect';
import { Autocomplete } from 'react-aria-components';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';

/**
 * The instance's rules of a kind: one for all workspaces, below it single workspaces treated
 * apart – each the same two rows: the key (the instance's or not, own ones or not) and the model
 * of the instance's key (the instance's, or picked by the workspace). For a workspace apart the
 * instance may set that model too. Removed, a workspace goes back to the rule for all.
 * `hasKey`: whether the instance has something active to hand on at all.
 */
export function WorkspaceRules({
  area,
  hasKey,
  onNotify,
}: {
  area: IntegrationArea;
  hasKey: boolean;
  onNotify: ShowToast;
}) {
  const policy = useSetIntegrationPolicy();
  const [adding, setAdding] = useState(false);
  // The rules open and close under their heading; closed at first.
  const [open, setOpen] = useState(false);
  const { kind, exceptions } = area;
  // The instance's active key – its models are what a workspace apart may be set to.
  const activeKey = area.keys.find((key) => key.active);
  const save = (workspaceId: string | null, rule: IntegrationRule | null, models?: Models) =>
    policy.mutate(
      { kind, workspaceId, rule, ...models },
      { onError: (error) => onNotify(error.message, 'danger') },
    );
  // Someone relies on the instance's key – but it has none active.
  const missing =
    !hasKey &&
    [area.rule, ...exceptions.map((exception) => exception.rule)].some((rule) => !rule.ownKeys);

  return (
    <Collapsible
      isExpanded={open}
      onExpandedChange={setOpen}
      className="flex flex-col gap-3 border-t border-hairline pt-4"
    >
      <CardHeader className="px-0">
        <CardTitle role="heading" aria-level={3} className="flex items-center gap-2 text-sm">
          <CollapsibleTrigger className="-ml-1 flex items-center gap-1 rounded-md pr-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Icon
              name={open ? 'expandMore' : 'chevronRight'}
              size={18}
              className="shrink-0 text-muted-foreground"
            />
            Was Workspaces nutzen dürfen
          </CollapsibleTrigger>
        </CardTitle>
        <CardDescription>
          Gilt für alle Workspaces – einzelne lassen sich darunter abweichend einstellen.
        </CardDescription>
      </CardHeader>
      <CollapsibleContent className="flex flex-col gap-3">
        {open && (
          <>
            <Entry name="Alle Workspaces" icon>
              <RuleGrid
                kind={kind}
                rule={area.rule}
                disabled={policy.isPending}
                onChange={(rule) => save(null, rule)}
                model={activeKey && area.rule.inherit === 'all' && <KeyModel apiKey={activeKey} />}
              />
            </Entry>
            {missing && (
              <p className="flex items-start gap-1.5 text-sm text-fg-muted">
                <Icon name="info" size={16} className="mt-0.5 shrink-0 text-fg-subtle" />
                Die {PLATFORM_NAME} hat noch keinen Key aktiv – Workspaces ohne eigene Keys haben
                das bis dahin nicht.
              </p>
            )}

            <div className="flex flex-col gap-2 pt-2">
              <h4 className="text-sm font-semibold text-fg">Abweichend pro Workspace</h4>
              {exceptions.length === 0 && !adding && (
                <p className="text-sm text-fg-subtle">
                  Noch keiner – etwa damit ein Workspace sein Modell selbst wählt oder eigene Keys
                  ergänzen darf.
                </p>
              )}
              {exceptions.map((exception) => (
                <Entry
                  key={exception.workspaceId}
                  name={exception.name}
                  onReset={() => save(exception.workspaceId, null)}
                  disabled={policy.isPending}
                >
                  <RuleGrid
                    kind={kind}
                    rule={exception.rule}
                    disabled={policy.isPending}
                    onChange={(rule) => save(exception.workspaceId, rule)}
                    model={
                      activeKey && (
                        <ModelPick
                          name={exception.name}
                          apiKey={activeKey}
                          model={exception.model}
                          createModel={exception.createModel}
                          quickModel={exception.quickModel}
                          free={exception.rule.inherit === 'key'}
                          disabled={policy.isPending}
                          onChange={(models) => save(exception.workspaceId, exception.rule, models)}
                        />
                      )
                    }
                  />
                </Entry>
              ))}
              {adding ? (
                <PickWorkspace
                  skip={exceptions.map((exception) => exception.workspaceId)}
                  onPick={(workspace) => {
                    setAdding(false);
                    // Starts as the rule for all; its rows change it.
                    save(workspace.id, area.rule);
                  }}
                  onCancel={() => setAdding(false)}
                />
              ) : (
                <div>
                  <Button variant="ghost" onPress={() => setAdding(true)}>
                    <Icon name="add" data-icon="inline-start" />
                    Workspace hinzufügen
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** One rule's card: who it is for – a workspace apart with the way back to the rule for all. */
function Entry({
  name,
  icon = false,
  onReset,
  disabled = false,
  children,
}: {
  name: string;
  icon?: boolean;
  onReset?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-control bg-surface-1 p-3">
      <div className="flex min-h-7 items-center gap-2">
        {icon && <Icon name="person" size={16} className="shrink-0 text-fg-subtle" />}
        <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">{name}</span>
        {onReset && (
          <Button
            aria-label={`${name} wieder wie alle Workspaces`}
            size="icon-sm"
            isDisabled={disabled}
            onPress={onReset}
            variant="ghost"
            title={`${name} wieder wie alle Workspaces`}
          >
            <Icon name="close" />
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * The two rows of a rule. Key: whether the workspace gets the instance's, and whether it may add
 * its own – never neither. Model (not for photos): the instance's, or the workspace picks; beside
 * it `model`, the model that applies or its start.
 */
function RuleGrid({
  kind,
  rule,
  disabled,
  onChange,
  model,
}: {
  kind: IntegrationKind;
  rule: IntegrationRule;
  disabled: boolean;
  onChange: (rule: IntegrationRule) => void;
  model?: ReactNode;
}) {
  const inherits = rule.inherit !== 'none';
  return (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3">
      <span className={ROW_LABEL}>Key</span>
      <div className="flex min-h-9 flex-wrap items-center gap-x-6 gap-y-2">
        <Labeled caption={`Von der ${PLATFORM_NAME}`}>
          <SegmentedControl
            label={`Key von der ${PLATFORM_NAME}`}
            value={inherits ? 'yes' : 'no'}
            segments={[
              { value: 'yes', label: 'Ja', disabled },
              {
                value: 'no',
                label: 'Nein',
                disabled: disabled || !rule.ownKeys,
                ...(!rule.ownKeys && {
                  title: `Ohne eigene Keys braucht es den der ${PLATFORM_NAME}.`,
                }),
              },
            ]}
            onChange={(value) => onChange({ ...rule, inherit: value === 'yes' ? 'all' : 'none' })}
          />
        </Labeled>
        <Labeled caption="Eigene ergänzen">
          <SegmentedControl
            label="Eigene Keys ergänzen"
            value={rule.ownKeys ? 'yes' : 'no'}
            segments={[
              { value: 'yes', label: 'Ja', disabled },
              {
                value: 'no',
                label: 'Nein',
                disabled: disabled || !inherits,
                ...(!inherits && { title: `Ohne den Key der ${PLATFORM_NAME} braucht es eigene.` }),
              },
            ]}
            onChange={(value) => onChange({ ...rule, ownKeys: value === 'yes' })}
          />
        </Labeled>
      </div>
      {kind !== 'photos' && (
        <>
          <span className={ROW_LABEL}>Modell</span>
          <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
            {inherits ? (
              <>
                <SegmentedControl
                  label={`Modell des Keys der ${PLATFORM_NAME}`}
                  value={rule.inherit === 'key' ? 'key' : 'all'}
                  segments={[
                    { value: 'all', label: `Von der ${PLATFORM_NAME}`, disabled },
                    { value: 'key', label: 'Selbst wählen', disabled },
                  ]}
                  onChange={(inherit) => onChange({ ...rule, inherit })}
                />
                {model}
              </>
            ) : (
              <span className="text-sm text-fg-subtle">
                Mit eigenem Key wählt der Workspace es selbst.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Level with the first line of controls beside it, however many lines they wrap to. */
const ROW_LABEL = 'flex h-9 items-center text-sm font-medium text-fg-muted';

function Labeled({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-sm text-fg-muted">
      {caption}
      {children}
    </span>
  );
}

/** The instance's key's own model by name – what „Von der Eigen-Plattform“ (`PLATFORM_NAME`) means for all. */
function KeyModel({ apiKey: key }: { apiKey: IntegrationKey }) {
  // Shared with the key's own row above: asked once.
  const models = useIntegrationModels(null, key.id, true);
  const nameOf = (id: string) => models.data?.models.find((each) => each.id === id)?.name ?? id;
  return (
    <span className="text-sm text-fg-subtle">
      {nameOf(key.model)}
      {key.kind === 'ai' &&
        key.createModel &&
        `, ${AI_MODEL_ROLES.create.label}: ${nameOf(key.createModel)}`}
      {key.kind === 'ai' &&
        key.quickModel &&
        `, ${AI_MODEL_ROLES.quick.label}: ${nameOf(key.quickModel)}`}
    </span>
  );
}

/**
 * The model of the instance's key in a workspace apart – fixed there, or (`free`) the one it
 * starts on until it picks its own. Empty: the key's own, as for all. The AI's models for calls
 * (`create`) and for quick requests beside it, alike.
 */
function ModelPick({
  name,
  apiKey: key,
  model,
  createModel,
  quickModel,
  free,
  disabled,
  onChange,
}: {
  name: string;
  apiKey: IntegrationKey;
  model: string | null;
  createModel: string | null;
  quickModel: string | null;
  free: boolean;
  disabled: boolean;
  onChange: (models: Models) => void;
}) {
  const models = useIntegrationModels(null, key.id, true);
  const offered = models.data?.models ?? [];
  const nameOf = (id: string) => offered.find((each) => each.id === id)?.name ?? id;
  const options = [
    { value: '', label: `${nameOf(key.model)} (wie alle)` },
    ...offered
      .filter((each) => each.id !== key.model)
      .map((each) => ({ value: each.id, label: each.name })),
  ];
  // Until the service answered: the current one at least.
  if (model && !offered.some((each) => each.id === model)) {
    options.push({ value: model, label: model });
  }
  const isAi = key.kind === 'ai';
  // Calls (`create`) on the key's own for that, else on the model it runs on there.
  const createStandard = key.createModel ?? model ?? key.model;
  // Quick requests on the key's own for them, else Haiku on Anthropic, else the model there.
  const quickStandard = key.quickModel ?? defaultQuickModel(key.provider, model ?? key.model);
  const pick = (
    <Select
      aria-label={
        free
          ? `Modell, mit dem ${name} startet`
          : isAi
            ? `Modell für ${AI_MODEL_ROLES.review.label} in ${name}`
            : `Modell für ${name}`
      }
      className="min-w-0"
      isDisabled={disabled}
      value={model ?? ''}
      onChange={(key) => onChange({ model: String(key) || null })}
    >
      <SelectTrigger size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} id={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
  return (
    <span className="flex min-w-0 flex-col gap-2 text-sm text-fg-muted">
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {free ? 'Startet mit' : isAi && `${AI_MODEL_ROLES.review.label}:`}
        {pick}
      </span>
      {isAi && (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {AI_MODEL_ROLES.create.label}:
          <RoleModelSelect
            className="min-w-0"
            role="create"
            where={`in ${name}`}
            offered={offered}
            standard={createStandard}
            standardLabel={key.createModel ? `${nameOf(key.createModel)} (wie alle)` : 'Wie oben'}
            current={createModel}
            disabled={disabled}
            onPick={(value) => onChange({ createModel: value })}
          />
        </span>
      )}
      {isAi && (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {AI_MODEL_ROLES.quick.label}:
          <RoleModelSelect
            className="min-w-0"
            role="quick"
            where={`in ${name}`}
            offered={offered}
            standard={quickStandard}
            standardLabel={
              key.quickModel
                ? `${nameOf(key.quickModel)} (wie alle)`
                : quickStandard === (model ?? key.model)
                  ? 'Wie oben'
                  : `${nameOf(quickStandard)} (Standard)`
            }
            current={quickModel}
            disabled={disabled}
            onPick={(value) => onChange({ quickModel: value })}
          />
        </span>
      )}
      {models.isError && (
        <FieldError>Die Modelle ließen sich nicht laden: {models.error.message}</FieldError>
      )}
    </span>
  );
}

/** The models of the instance's key set for a workspace apart; `null`: the key's own. */
type Models = { model?: string | null; createModel?: string | null; quickModel?: string | null };

/** A workspace found by name – those already apart left out. */
function PickWorkspace({
  skip,
  onPick,
  onCancel,
}: {
  skip: string[];
  onPick: (workspace: { id: string; name: string }) => void;
  onCancel: () => void;
}) {
  const [q, setQ] = useState('');
  const list = useInstanceWorkspaces(q.trim(), 0);
  const found = (list.data?.workspaces ?? []).filter((workspace) => !skip.includes(workspace.id));

  return (
    <div className="flex flex-col gap-2">
      <Autocomplete inputValue={q} onInputChange={setQ}>
        <div className="flex items-start gap-2">
          <TextField className="min-w-0 flex-1">
            <Label>Workspace suchen</Label>
            <Input
              autoFocus
              placeholder="Name"
              onKeyDown={(event) => {
                // Moved to one (↑ ↓): the Autocomplete took it already.
                if (event.key !== 'Enter' || event.defaultPrevented) return;
                event.preventDefault();
                const first = found[0];
                if (first) onPick(first);
              }}
            />
          </TextField>
          <Button size="lg" variant="ghost" onPress={onCancel} className="mt-[22px]">
            Abbrechen
          </Button>
        </div>
        {list.isError && <FieldError>{list.error.message}</FieldError>}
        {list.data && found.length === 0 && (
          <p className="text-sm text-fg-subtle">Kein weiterer Workspace gefunden.</p>
        )}
        <ListBox
          aria-label="Gefundene Workspaces"
          items={found.slice(0, 6)}
          onAction={(id) => {
            const workspace = found.find((one) => one.id === id);
            if (workspace) onPick(workspace);
          }}
          className="flex flex-col"
        >
          {(workspace) => (
            <ListBoxItem id={workspace.id} textValue={workspace.name} className="px-3 py-2">
              <span className="min-w-0 truncate text-body text-fg">{workspace.name}</span>
              {workspace.joinDomain && (
                <span className="text-sm text-fg-subtle">{workspace.joinDomain}</span>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Autocomplete>
    </div>
  );
}
