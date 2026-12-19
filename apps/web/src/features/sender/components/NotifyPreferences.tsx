import { useId } from 'react';
import { askToNotify, NOTIFY_ABOUT as ABOUT, useNotifyPrefs } from '@/lib/notify-prefs';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
  FieldTitle,
} from '@/components/ui/field';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/icon';

/**
 * Sender's notifications in `/einstellungen`: allow them (browsers ask only at a click), silence
 * them here once allowed, or bring back the offer in the account menu. A block in the browser is the
 * browser's to lift – it says where.
 */
export function NotifyPreferences() {
  const switchId = useId();
  const switchId2 = useId();
  const { state, later, muted, setLater, setMuted } = useNotifyPrefs();
  return (
    <Card
      id="benachrichtigungen"
      role="region"
      aria-label="Benachrichtigungen"
      className="scroll-mt-4"
    >
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name="notifications" size={20} className="text-muted-foreground" />
          Benachrichtigungen
        </CardTitle>
        <CardDescription>{`${ABOUT} Gilt für diesen Browser.`}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {/* shadcn's fields, a separator between them. */}
        <FieldGroup>
          {state === 'on' && (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={switchId}>Am Computer melden</FieldLabel>
                <FieldDescription id={`${switchId}-description`}>
                  Nachrichten aus anderen Chats als dem offenen, Erwähnungen und Anrufe; Nachrichten
                  auch, wenn Sender geschlossen ist
                </FieldDescription>
              </FieldContent>
              <Switch
                id={switchId}
                isSelected={!muted}
                onChange={(on) => setMuted(!on)}
                aria-describedby={`${switchId}-description`}
              />
            </Field>
          )}
          {state === 'ask' && (
            <>
              <Field orientation="responsive">
                <FieldContent>
                  <FieldTitle>Am Computer melden</FieldTitle>
                  <FieldDescription>
                    Noch nicht erlaubt – der Browser fragt nach einem Klick
                  </FieldDescription>
                </FieldContent>
                <Button onPress={() => void askToNotify()}>Einschalten</Button>
              </Field>
              <FieldSeparator />
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={switchId2}>Im Kontomenü anbieten</FieldLabel>
                  <FieldDescription id={`${switchId2}-description`}>
                    „Nichts verpassen“ im Kontomenü, bis du es einschaltest
                  </FieldDescription>
                </FieldContent>
                <Switch
                  id={switchId2}
                  isSelected={!later}
                  onChange={(on) => setLater(!on)}
                  aria-describedby={`${switchId2}-description`}
                />
              </Field>
            </>
          )}
          {state === 'off' && (
            <Field>
              <FieldContent>
                <FieldTitle>Im Browser blockiert</FieldTitle>
                <FieldDescription>
                  Erlaube sie über das Symbol links in der Adressleiste (Website-Einstellungen).
                </FieldDescription>
              </FieldContent>
            </Field>
          )}
          {state === 'none' && (
            <FieldDescription>Dieser Browser zeigt keine Benachrichtigungen.</FieldDescription>
          )}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
