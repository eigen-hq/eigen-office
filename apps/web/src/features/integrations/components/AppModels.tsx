import type { ReactNode } from 'react';
import { AppMark, type AppName } from '@/features/cloud';
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';

/**
 * The AI's models: Cloud's agents and chats run on the main one (`runTurn`), Sender's mail AI and
 * quick summaries on the quick one (`runToolCall`).
 */
const APPS: readonly { app: AppName; name: string; models: string }[] = [
  { app: 'cloud', name: 'Cloud', models: 'Agenten und Chats – auf dem Modell für Review' },
  {
    app: 'sender',
    name: 'Sender',
    models:
      'KI zur Mail, Spam, Neues – auf dem Modell für schnelle Aufträge; der Agent im Anruf auf dem unter „Notizen in Anrufen“ gewählten',
  },
];

/** Once per section: which apps run on the keys below, and what each picks there. */
export function AppModelsOverview() {
  return (
    <ul aria-label="Apps mit eigenen Modellen" className="grid gap-2 sm:grid-cols-2">
      {APPS.map(({ app, name, models }) => (
        <li key={app} className="min-w-0">
          {/* Equal heights side by side, its words from the top as in the other card. */}
          <Item variant="muted" className="h-full items-start">
            <ItemContent>
              <ItemTitle>
                <AppMark app={app} width={18} />
                {name}
              </ItemTitle>
              <ItemDescription>{models}</ItemDescription>
            </ItemContent>
          </Item>
        </li>
      ))}
    </ul>
  );
}

/** The models on a key: a line per thing the apps ask of the AI. */
export function AppModels({ children }: { children: ReactNode }) {
  return (
    <div role="group" aria-label="Modelle" className="flex flex-col gap-3">
      <span className="text-sm font-medium text-fg">Modelle</span>
      {children}
    </div>
  );
}
