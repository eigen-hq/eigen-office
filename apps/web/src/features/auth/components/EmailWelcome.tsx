import { useState } from 'react';
import { USER_NAME_MAX } from '@slider/shared';
import { useRegisterPasskey, useUpdateMe } from '@/lib/api';
import { isPasskeyCancel, passkeyErrorMessage, passkeysSupported } from '@/lib/passkeys';
import { CenteredCard, CenteredLayout } from '@/shell/layouts/CenteredLayout';
import { Icon } from '@/components/icon';
import { PasskeyMark } from '@/components/brand/passkey-mark';
import { loadPage } from '../lib/load-page';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';

/** A new account by mail: how others see you, and a passkey so the next login needs no mail. */
export function EmailWelcome({ redirectTo }: { redirectTo: string }) {
  const [name, setName] = useState('');
  const [supported] = useState(passkeysSupported);
  const passkey = useRegisterPasskey();
  const updateMe = useUpdateMe();
  const passkeyError =
    passkey.error && !isPasskeyCancel(passkey.error) ? passkeyErrorMessage(passkey.error) : null;
  const error = updateMe.error?.message ?? passkeyError;

  const finish = () => {
    const trimmed = name.trim();
    if (!trimmed) return loadPage(redirectTo);
    updateMe.mutate({ name: trimmed }, { onSuccess: () => loadPage(redirectTo) });
  };

  return (
    <CenteredLayout docTitle="Willkommen | Slider">
      <CenteredCard
        icon={<Icon name="person" size={28} />}
        title="Dein Konto ist da"
        message="Sag noch, wie andere dich sehen – und leg einen Passkey an, dann meldest du dich künftig ohne Mail an."
      >
        <form
          className="flex w-full flex-col gap-3 text-left"
          onSubmit={(event) => {
            event.preventDefault();
            finish();
          }}
        >
          <TextField value={name} onChange={setName} isDisabled={updateMe.isPending}>
            <Label>Dein Name</Label>
            <Input
              placeholder="Vor- und Nachname"
              autoComplete="name"
              autoFocus
              maxLength={USER_NAME_MAX}
            />
          </TextField>
          {supported && (
            <Button
              variant="outline"
              size="lg"
              isPending={passkey.isPending}
              isDisabled={passkey.isSuccess}
              onPress={() => passkey.mutate()}
              className="w-full"
            >
              {passkey.isPending && <Spinner data-icon="inline-start" />}
              {!passkey.isPending &&
                (passkey.isSuccess ? (
                  <Icon name="check" data-icon="inline-start" />
                ) : (
                  <PasskeyMark size={18} />
                ))}
              {passkey.isSuccess ? 'Passkey angelegt' : 'Passkey anlegen'}
            </Button>
          )}
          <Button
            type="submit"
            size="lg"
            isPending={updateMe.isPending || updateMe.isSuccess}
            className="w-full"
          >
            {updateMe.isPending || (updateMe.isSuccess && <Spinner data-icon="inline-start" />)}
            Weiter
          </Button>
          <Button variant="ghost" onPress={() => loadPage(redirectTo)} className="mx-auto">
            Später
          </Button>
          {error && <FieldError>{error}</FieldError>}
        </form>
      </CenteredCard>
    </CenteredLayout>
  );
}
