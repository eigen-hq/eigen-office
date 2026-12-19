import { useState, type FormEvent } from 'react';
import { PRODUCT_COMPOUND } from '@slider/shared';
import { useCloudStatus, useStartCloudSignIn } from '@/lib/api';
import { Icon } from '@/components/icon';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { TextField } from '@/components/ui/text-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/ui/field';
import { IconTile } from '@/components/icon-tile';
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemMedia,
  ItemDescription,
  ItemActions,
} from '@/components/ui/item';

/** `/konto`'s "Anmeldung" card in the desktop app. */

/**
 * The desktop app has no login of its own (BER-201): its account is the one on its Slider server,
 * signed in in the browser – there over the company's login. „Anmelden“ as
 * in the account menu, to the server signed in to last; „Server ändern“ for a self-hosted one,
 * like Bitwarden. „Abmelden“ stays in the account menu.
 */
export function CloudLoginSection() {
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

  return (
    <section aria-label="Anmelden mit" className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Anmelden mit</h3>
      {cloud.isPending ? (
        <Spinner />
      ) : cloud.isError ? (
        <p className="text-sm text-destructive">{cloud.error.message}</p>
      ) : (
        <ItemGroup>
          <Item role="listitem" size="sm" className="flex-nowrap">
            <ItemMedia>
              <IconTile tone="inherit">
                <Icon name="person" size={20} className="text-muted-foreground" />
              </IconTile>
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="max-w-full min-w-0">
                <span className="truncate">{account ? account.name : `Konto auf ${host}`}</span>
              </ItemTitle>
              <ItemDescription className="line-clamp-none truncate">
                {account
                  ? account.email
                    ? `${account.email} | ${host}`
                    : host
                  : 'Nicht angemeldet. Im Browser über eure Firmen-Anmeldung.'}
              </ItemDescription>
            </ItemContent>
            {!account && !choosing && (
              <ItemActions>
                <Button
                  variant="outline"
                  isPending={startCloud.isPending}
                  onPress={() => startCloud.mutate(undefined)}
                >
                  {startCloud.isPending && <Spinner data-icon="inline-start" />}
                  Anmelden
                </Button>
              </ItemActions>
            )}
          </Item>
          {startCloud.isError && !choosing && (
            <li>
              <FieldError>{startCloud.error.message}</FieldError>
            </li>
          )}
          {!account &&
            (choosing ? (
              <li>
                <form onSubmit={submit} className="flex flex-col gap-3">
                  <TextField
                    value={typed}
                    onChange={setTyped}
                    isDisabled={startOther.isPending}
                    isInvalid={startOther.isError}
                  >
                    <Label>{`Adresse des ${PRODUCT_COMPOUND}-Servers`}</Label>
                    <Input
                      placeholder="office.firma.de"
                      inputMode="url"
                      autoComplete="url"
                      autoFocus
                    />
                    <FieldError>{startOther.isError ? startOther.error.message : null}</FieldError>
                  </TextField>
                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      isPending={startOther.isPending}
                      isDisabled={!typed.trim()}
                      size="lg"
                      className="flex-1"
                    >
                      {startOther.isPending && <Spinner data-icon="inline-start" />}
                      Anmelden
                    </Button>
                    <Button
                      variant="ghost"
                      onPress={() => {
                        setChoosing(false);
                        startOther.reset();
                      }}
                      size="lg"
                    >
                      Abbrechen
                    </Button>
                  </div>
                </form>
              </li>
            ) : (
              <li>
                <Button
                  variant="ghost"
                  onPress={() => {
                    startCloud.reset();
                    setChoosing(true);
                  }}
                >
                  Server ändern
                </Button>
              </li>
            ))}
        </ItemGroup>
      )}
    </section>
  );
}
