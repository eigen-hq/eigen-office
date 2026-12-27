# Animationen

Was sich in der App bewegt, nach Bereich. Die Dauer unserer eigenen Bewegungen stellt man unter
Einstellungen → Darstellung → **Animation in ms** ein (hier: Animationsdauer) (pro Browser, `lib/preferences/motion-ms.ts`):
Kurz 150 ms, Normal 300 ms (Vorgabe), Lang 500 ms, Sehr lang 750 ms; ein Punkt daneben fährt so lange. „Bewegung reduzieren“ des Geräts
schaltet sie immer ab. Neue eigene Animationen nehmen ihre Dauer von `useMotionMs()` und kommen
hier in die Liste.

## Mail

Alles in `apps/web/src/features/chat/components/mail/MailInbox.tsx`, mit Motion (`motion/react`).

| Was                        | Wann                                                                             | Wie                                                                                                                                                                                                                                                 | Dauer                                     |
| -------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Ordner wechseln            | jeder Tab: Posteingang, Später, Archiv, Gesendet, Spam, Papierkorb, Geplant      | Liste (oder „Keine Mails“) gleitet 64 px zur Seite und blendet ein/aus, Richtung nach der Reihenfolge der Tabs; die neue Liste startet erst, wenn der Browser mit ihrem Aufbau fertig ist (große Ordner wie das Archiv brauchen dafür einen Moment) | halbe Animationsdauer (200 ms bei Normal) |
| Verlaufsmails erscheinen   | Mail mit Verlauf geöffnet: ihre Mails aus Archiv, Gesendet … kommen in die Liste | Zeile wächst von 0 auf ihre Höhe und blendet ein, Abstand wächst mit, die Zeilen darunter rücken                                                                                                                                                    | Animationsdauer                           |
| Verlaufsmails verschwinden | Mail geschlossen oder eine andere geöffnet                                       | Zeile schrumpft an ihrer Stelle auf 0 und blendet aus, die Zeilen darunter rücken nach; beim Wechsel gleichzeitig mit dem Erscheinen der neuen                                                                                                      | Animationsdauer                           |
| Zeile geht                 | Erledigt, Später, Löschen                                                        | wie „Verlaufsmails verschwinden“                                                                                                                                                                                                                    | Animationsdauer                           |
| Zeile kommt                | Rückgängig, neue Mail                                                            | wie „Verlaufsmails erscheinen“                                                                                                                                                                                                                      | Animationsdauer                           |

Die Liste ist virtualisiert (nur Zeilen im Bild stehen in der Seite, React Arias `Virtualizer`):
eine Zeile wächst und schrumpft samt ihrem Abstand von 4 px, der Virtualizer misst sie dabei jedes
Bild neu und rückt die darunter nach (`MailRowsLayout`).

Nicht bei mehr als 20 Zeilen auf einmal (eine Seite ältere Mails nachgeladen) und nicht beim
Wechsel von Ordner, Suche oder Filter – dort gleitet die ganze Liste.

Ohne Animation: Auf- und Zuklappen der Mails im Verlauf rechts.

## Gedrückt halten

Zeilen, Leiste und Zeitleiste reagieren nach der nächstlängeren Stufe: Kurz 300 ms, Normal 500 ms, Lang 750 ms,
Sehr lang 1000 ms (`holdMs`, `lib/preferences/motion-ms.ts`). So lange gibt die Zeile unter dem Finger nach (`holdDown`);
geht das Menü auf, hebt sie sich ab und die Seite dahinter wird unscharf (`liftOut`, eine Stufe schneller als eingestellt).
Die Liste dahinter lässt sich weiter scrollen, Zeile und Menü wandern mit; am Ende bekommt sie dafür Platz und gleitet
beim Schließen zurück (`makeRoom`, ebenso schnell).

## Leiste am Handy

Falten zum Kreis und Aufklappen, die Suche darüber kommt daneben herunter (`BarFoldMove`, `components/motion.tsx`):
Animationsdauer. Nur `transform` und `opacity`, damit sie auch läuft, während die Seite rechnet.

## Überall (shadcn, unverändert)

Menüs, Popover, Dialoge und Tooltips blenden mit leichtem Zoom ein und aus (`tw-animate-css`), mit
shadcns eigener Dauer – die Animationsdauer gilt dort nicht.
