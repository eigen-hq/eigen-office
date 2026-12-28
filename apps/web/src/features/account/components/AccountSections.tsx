import { useState, type FormEvent } from 'react';
import { PRODUCT_COMPOUND } from '@slider/shared';
import { useCloudStatus, useStartCloudSignIn } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field';
import { SettingRow, SettingValue } from '@/components/settings';
import { t } from '@/lib/i18n';

/**
 * The desktop app has no login of its own (BER-201): its account is the one on its Slider server,
 * signed in in the browser – there over the company's login. „Anmelden“
 * goes to the server signed in to last; „Server ändern“ for a self-hosted one, like Bitwarden.
 * „Abmelden“ stands under it (`PreferencesPanel`).
 */
export function CloudLoginRows() {
  const cloud = useCloudStatus(true);
  const startCloud = useStartCloudSignIn();
  const startOther = useStartCloudSignIn();
  const [choosing, setChoosing] = useState(false);
  const [typed, setTyped] = useState('');
  const account = cloud.data?.account ?? null;
  const host = cloud.data ? new URL(cloud.data.server).host : '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startOther.mutate(typed, {
      onSuccess: () => {
        setChoosing(false);
        setTyped('');
      },
    });
  };

  if (cloud.isPending) return <Spinner />;
  if (cloud.isError) return <FieldError>{cloud.error.message}</FieldError>;
  if (account)
    return (
      <SettingRow label={t('Angemeldet als')} hint={t('Auf {{host}}', { host })}>
        <SettingValue>{account.email ?? account.name}</SettingValue>
      </SettingRow>
    );
  return (
    <>
      <SettingRow
        label={t('Konto auf {{host}}', { host })}
        hint={t('Nicht angemeldet. Im Browser über eure Firmen-Anmeldung.')}
      >
        {!choosing && (
          <Button isPending={startCloud.isPending} onPress={() => startCloud.mutate(undefined)}>
            {startCloud.isPending && <Spinner data-icon="inline-start" />}
            {t('Anmelden')}
          </Button>
        )}
      </SettingRow>
      {startCloud.isError && !choosing && <FieldError>{startCloud.error.message}</FieldError>}
      <SettingRow label={t('Anderer Server')} wrap>
        {choosing ? (
          <form onSubmit={submit}>
            <TextField
              aria-label={t('Adresse des {{productCompound}}-Servers', {
                productCompound: PRODUCT_COMPOUND,
              })}
              value={typed}
              onChange={setTyped}
              isDisabled={startOther.isPending}
              isInvalid={startOther.isError}
            >
              <div className="flex items-center gap-2">
                <Input placeholder="office.firma.de" inputMode="url" autoComplete="url" autoFocus />
                <Button type="submit" isPending={startOther.isPending} isDisabled={!typed.trim()}>
                  {startOther.isPending && <Spinner data-icon="inline-start" />}
                  {t('Anmelden')}
                </Button>
                <Button
                  variant="ghost"
                  onPress={() => {
                    setChoosing(false);
                    startOther.reset();
                  }}
                >
                  {t('Abbrechen')}
                </Button>
              </div>
              <FieldError>{startOther.isError ? startOther.error.message : null}</FieldError>
            </TextField>
          </form>
        ) : (
          <Button
            variant="secondary"
            onPress={() => {
              startCloud.reset();
              setChoosing(true);
            }}
          >
            {t('Server ändern')}
          </Button>
        )}
      </SettingRow>
    </>
  );
}
