import { useId, useState } from 'react';
import {
  addIntegrationKeyInputSchema,
  INTEGRATION_PROVIDERS,
  isSpeechKind,
  PRODUCT_NAME,
  PROVIDER_BASE_URLS,
  PROVIDER_LABELS,
  providerAddress,
  SERVER_PROVIDER,
  type IntegrationKind,
  type IntegrationProvider,
} from '@slider/shared';
import { useAddIntegrationKey } from '@/lib/api';
import { KEY_PAGES, KEY_PLACEHOLDERS } from '../lib/providers';
import { ProviderLogo } from './ProviderLogo';
import { Button } from '@/components/ui/button';
import { Link } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import { RadioGroup, RadioGroupCard } from '@/components/ui/radio-group';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldDescription, FieldError } from '@/components/ui/field';

/**
 * A new key: its service picked by its mark, then the key – and the address, where the service
 * has one of its own (a service speaking OpenAI's API) or may differ (Aleph Alpha on
 * premises). Checked with the service before it is stored.
 */
export function KeyForm({
  workspaceId,
  kind,
  onDone,
  onCancel,
}: {
  workspaceId: string | null;
  kind: IntegrationKind;
  /** `activated`: it became the active key. */
  onDone: (activated: boolean) => void;
  onCancel?: () => void;
}) {
  const save = useAddIntegrationKey(workspaceId);
  const providers = INTEGRATION_PROVIDERS[kind];
  const [provider, setProvider] = useState<IntegrationProvider>(providers[0]);
  const providerLabel = useId();
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [errors, setErrors] = useState<{ apiKey?: string; baseUrl?: string }>({});
  const keyPage = KEY_PAGES[provider];
  const address = providerAddress(provider);
  const label = PROVIDER_LABELS[provider];
  const selfHosted = provider === SERVER_PROVIDER;
  const named = provider === 'custom' || selfHosted ? 'dem Dienst' : label;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = addIntegrationKeyInputSchema.safeParse({
          kind,
          provider,
          apiKey,
          baseUrl: address === 'none' ? null : baseUrl.trim() || null,
        });
        if (!parsed.success) {
          const next: { apiKey?: string; baseUrl?: string } = {};
          for (const issue of parsed.error.issues) {
            const field = issue.path[0] === 'baseUrl' ? 'baseUrl' : 'apiKey';
            next[field] ??= issue.message;
          }
          setErrors(next);
          return;
        }
        setErrors({});
        save.mutate(parsed.data, {
          onSuccess: (integrations) => {
            setApiKey('');
            setBaseUrl('');
            // Newest first: the first of its service with its key's end is the one just stored.
            onDone(
              integrations.areas[kind].keys.find(
                (key) =>
                  key.provider === parsed.data.provider &&
                  key.hint.endsWith(parsed.data.apiKey.slice(-4)),
              )?.active ?? false,
            );
          },
          onError: (failure) => setErrors({ apiKey: failure.message }),
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span id={providerLabel} className="mb-1.5 text-sm font-medium text-fg">
          Anbieter
        </span>
        <RadioGroup
          aria-labelledby={providerLabel}
          value={provider}
          onChange={(option) => {
            setProvider(option as typeof provider);
            setErrors({});
          }}
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {providers.map((option) => (
            <RadioGroupCard key={option} value={option} className="min-h-16 items-center">
              <span className="flex flex-col items-center gap-1.5 text-center text-xs text-fg-muted group-data-selected/radio-group-card:text-fg">
                <ProviderLogo provider={option} size={22} className="text-fg" />
                {PROVIDER_LABELS[option]}
              </span>
            </RadioGroupCard>
          ))}
        </RadioGroup>
      </div>
      {address !== 'none' && (
        <TextField value={baseUrl} onChange={setBaseUrl} isInvalid={!!errors.baseUrl}>
          <Label>{address === 'required' ? 'Adresse des Dienstes' : 'Adresse (optional)'}</Label>
          <Input
            placeholder={
              PROVIDER_BASE_URLS[provider] ??
              (selfHosted ? 'http://stt:8000/v1' : 'https://openrouter.ai/api/v1')
            }
          />
          <FieldDescription>
            {address === 'required'
              ? selfHosted
                ? 'Bis vor „/audio/transcriptions“ – z. B. der Whisper-Dienst aus deploy/stt. Die Aufnahmen verlassen euer Netz nicht.'
                : isSpeechKind(kind)
                  ? 'Bis vor „/audio/transcriptions“ – ein Dienst mit OpenAI-kompatibler Schnittstelle.'
                  : kind === 'images'
                    ? 'Bis vor „/images/generations“ – ein Dienst mit OpenAI-kompatibler Schnittstelle.'
                    : 'Bis vor „/chat/completions“ – z. B. OpenRouter, Azure oder ein eigener Server mit OpenAI-kompatibler Schnittstelle.'
              : provider === 'black-forest-labs'
                ? `Leer: ${PROVIDER_BASE_URLS[provider]} – Rechenzentren in der EU. Weltweit: https://api.bfl.ai/v1.`
                : `Leer: ${PROVIDER_BASE_URLS[provider]}. Für eine eigene Installation deren Adresse.`}
          </FieldDescription>
          <FieldError>{errors.baseUrl}</FieldError>
        </TextField>
      )}
      <TextField value={apiKey} onChange={setApiKey} isInvalid={!!errors.apiKey}>
        <Label>{selfHosted ? 'API-Key (optional)' : 'API-Key'}</Label>
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={KEY_PLACEHOLDERS[provider]}
        />
        <FieldDescription>
          {selfHosted
            ? `Nur falls der Dienst einen verlangt. ${PRODUCT_NAME} fragt ihn nach seinen Modellen und wählt ein passendes.`
            : `${PRODUCT_NAME} prüft den Key bei ${named}${kind === 'photos' ? '' : ', wählt ein passendes Modell'} und speichert ihn verschlüsselt. Angezeigt wird danach nur sein Ende.`}
        </FieldDescription>
        <FieldError>{errors.apiKey}</FieldError>
      </TextField>
      {keyPage && (
        <Link href={keyPage} target="_blank" rel="noreferrer" className="self-start text-sm">
          Key bei {label} anlegen
        </Link>
      )}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="lg"
          isPending={save.isPending}
          isDisabled={
            (!selfHosted && !apiKey.trim()) || (address === 'required' && !baseUrl.trim())
          }
        >
          {save.isPending && <Spinner data-icon="inline-start" />}
          {save.isPending ? 'Wird geprüft …' : 'Speichern'}
        </Button>
        {onCancel && (
          <Button size="lg" variant="ghost" onPress={onCancel}>
            Abbrechen
          </Button>
        )}
      </div>
    </form>
  );
}
