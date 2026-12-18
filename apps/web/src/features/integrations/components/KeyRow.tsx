import { Fragment, useState } from 'react';
import { SERVER_PROVIDER, defaultQuickModel, type IntegrationKey } from '@slider/shared';
import { useIntegrationModels, useRemoveIntegrationKey, useUpdateIntegrationKey } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { serviceName } from '../lib/providers';
import { AI_MODEL_ROLES } from '../lib/ai-models';
import { AppModels } from './AppModels';
import { ModelLine } from './ModelLine';
import { ProviderLogo } from './ProviderLogo';
import { RoleModelSelect } from './RoleModelSelect';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

/**
 * One stored key: its service, model and state – set active (or no longer use it), another
 * model, remove. `workspaceId` `null`: the instance's. `fallback`: what applies once it is no
 * longer used (the instance's) – a row of its own then, set active instead of this one.
 */
export function KeyRow({
  workspaceId,
  apiKey: key,
  fallback,
  onNotify,
}: {
  workspaceId: string | null;
  apiKey: IntegrationKey;
  fallback: string | null;
  onNotify: ShowToast;
}) {
  const update = useUpdateIntegrationKey(workspaceId);
  const remove = useRemoveIntegrationKey(workspaceId);
  const [removing, setRemoving] = useState(false);
  const hasModel = key.kind !== 'photos';
  // Asked of the service right away (cached a while): the list is there when it is opened.
  const models = useIntegrationModels(workspaceId, key.id, hasModel);
  const name = serviceName(key);
  const options = models.data?.models.some((model) => model.id === key.model)
    ? models.data.models
    : [{ id: key.model, name: key.model }, ...(models.data?.models ?? [])];
  const nameOf = (id: string) => options.find((model) => model.id === id)?.name ?? id;
  // The AI's second model, for calls (`create`): none of its own runs on the first.
  const isAi = key.kind === 'ai';
  // The AI's models are Slider's own, in its box; the key's state stays with the key above.
  const ModelsBox = isAi ? AppModels : Fragment;
  // Quick requests without a model of their own: Haiku on Anthropic, else the key's model.
  const quickStandard = defaultQuickModel(key.provider, key.model);
  const pending = (field: 'active' | 'recheck') =>
    update.isPending && update.variables?.[field] !== undefined;
  const toggle = key.active ? (
    !fallback && (
      <Button
        size="xs"
        variant="ghost"
        isPending={pending('active')}
        onPress={() => update.mutate({ keyId: key.id, active: false })}
      >
        {pending('active') && <Spinner data-icon="inline-start" />}
        Nicht mehr nutzen
      </Button>
    )
  ) : (
    <Button
      size="xs"
      variant="secondary"
      isPending={pending('active')}
      onPress={() => update.mutate({ keyId: key.id, active: true })}
    >
      {pending('active') && <Spinner data-icon="inline-start" />}
      Aktiv setzen
    </Button>
  );

  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <ProviderLogo provider={key.provider} size={18} className="text-fg" />
        <span className="text-body font-medium text-fg">{name}</span>
        {/* Self-hosted: where it answers – and maybe no key at all. */}
        {key.provider === SERVER_PROVIDER && key.baseUrl && (
          <code className="text-body text-fg-muted">{key.baseUrl}</code>
        )}
        {key.hint ? (
          <code className="text-body text-fg-muted">{key.hint}</code>
        ) : (
          <Badge variant="secondary">Ohne Key</Badge>
        )}
        {key.error ? (
          <Badge variant="warning">Pausiert</Badge>
        ) : key.active ? (
          <Badge variant="success">Aktiv</Badge>
        ) : null}
        <span className="text-xs text-fg-subtle">
          von {key.setByName}, {formatDateTime(key.setAt)}
        </span>
        <span className="ml-auto flex items-center gap-1">
          {/* Without a model there is no second line to hold it. */}
          {(!hasModel || isAi) && toggle}
          <Button
            aria-label="Key entfernen"
            size="icon"
            onPress={() => setRemoving(true)}
            variant="ghost"
            title="Key entfernen"
          >
            <Icon name="delete" />
          </Button>
        </span>
      </div>
      <ModelsBox>
        {hasModel && (
          <ModelLine role={isAi ? 'review' : null} end={isAi ? undefined : toggle}>
            <Select
              aria-label={
                isAi
                  ? `Modell für ${AI_MODEL_ROLES.review.label} mit ${name}`
                  : `Modell für ${name}`
              }
              isDisabled={update.isPending}
              value={key.model}
              onChange={(model) => update.mutate({ keyId: key.id, model: String(model) })}
            >
              <SelectTrigger size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {/* Until the service answered (or when it does not): just the current one. */}
                  {options.map((model) => (
                    <SelectItem key={model.id} id={model.id}>
                      {model.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {models.isFetching && !models.data && (
              <Spinner aria-label="Modelle werden geladen" className="size-3.5" />
            )}
          </ModelLine>
        )}
        {isAi && (
          <ModelLine role="create">
            <RoleModelSelect
              role="create"
              where={`mit ${name}`}
              offered={models.data?.models ?? []}
              standard={key.model}
              standardLabel={`Wie oben (${nameOf(key.model)})`}
              current={key.createModel}
              disabled={update.isPending}
              onPick={(model) => update.mutate({ keyId: key.id, createModel: model })}
            />
          </ModelLine>
        )}
        {isAi && (
          <ModelLine role="quick">
            <RoleModelSelect
              role="quick"
              where={`mit ${name}`}
              offered={models.data?.models ?? []}
              standard={quickStandard}
              standardLabel={
                quickStandard === key.model
                  ? `Wie oben (${nameOf(key.model)})`
                  : `${nameOf(quickStandard)} (Standard)`
              }
              current={key.quickModel}
              disabled={update.isPending}
              onPick={(model) => update.mutate({ keyId: key.id, quickModel: model })}
            />
          </ModelLine>
        )}
      </ModelsBox>
      {update.error && <FieldError>{update.error.message}</FieldError>}
      {models.isError && !key.error && (
        <FieldError>Die Modelle ließen sich nicht laden: {models.error.message}</FieldError>
      )}
      {key.error && (
        <Alert variant="warning">
          <Icon name="warning" />
          <AlertTitle>{`${name} nimmt keine Aufträge an`}</AlertTitle>
          <AlertDescription>
            {key.error} Danach den Key erneut prüfen – oder einen neuen hinterlegen, der übernimmt.
            <div className="mt-2">
              <Button
                size="xs"
                variant="secondary"
                isPending={pending('recheck')}
                onPress={() =>
                  update.mutate(
                    { keyId: key.id, recheck: true },
                    {
                      onSuccess: () =>
                        onNotify(
                          `${name} antwortet wieder – fehlt noch Guthaben, pausiert der Key beim nächsten Auftrag erneut`,
                        ),
                    },
                  )
                }
              >
                {pending('recheck') && <Spinner data-icon="inline-start" />}
                Erneut prüfen
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        title={key.hint ? 'API-Key entfernen?' : `${name} entfernen?`}
        description={`${key.active ? (fallback ? `Danach gilt wieder ${fallback}. ` : 'Danach ist das aus, bis ihr einen anderen Key aktiv setzt. ') : ''}${key.hint ? `Bei ${name} bleibt der Key gültig – löscht ihn dort, wenn ihr ihn nicht mehr braucht.` : 'Der Dienst selbst läuft weiter.'}`}
        confirmLabel="Entfernen"
        confirmIcon="delete"
        pending={remove.isPending}
        error={remove.error?.message}
        onConfirm={() => remove.mutate(key.id, { onSuccess: () => setRemoving(false) })}
      />
    </li>
  );
}
