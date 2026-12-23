import type { ReactNode } from 'react';
import {
  CaretDownIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  ExportIcon,
  PlusSquareIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import { appTitle, useCurrentApp } from '@/lib/apps';
import { openInstallPrompt, useInstallState, type Phone } from '@/lib/install';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Separator } from '@/components/ui/separator';
import sky from '../assets/sky.webp';

/** The installed app's name, under its icon on the home screen (`cloud.webmanifest`). */
const APP_NAME = 'Eigen';

/**
 * The way to install the web app on this phone: Chrome's own dialog where it offers one, else the
 * steps by hand (an iPhone lets no page install itself). It looks like the website and its mails,
 * where people come from (the user, 2026-12-23), not like the office.
 */
export function InstallPage({ phone }: { phone: Phone }) {
  const state = useInstallState();
  const homeScreen = phone === 'iphone' ? 'Home-Bildschirm' : 'Startbildschirm';
  if (state === 'installed')
    return (
      <Page
        title={`${APP_NAME} ist installiert`}
        hint="Alles bereit."
        text={`Öffne „${APP_NAME}“ auf deinem ${homeScreen}.`}
      />
    );
  const steps: Step[] =
    phone === 'iphone'
      ? [
          // As Safari has it since iOS 26: „Teilen“ in the menu, the entry folded away.
          { icon: <ExportIcon />, text: 'Unter „•••“ auf „Teilen“ tippen' },
          { icon: <CaretDownIcon />, text: '„Mehr anzeigen“ wählen' },
          { icon: <PlusSquareIcon />, text: '„Zum Home-Bildschirm“ wählen' },
        ]
      : [
          { icon: <DotsThreeVerticalIcon />, text: 'Menü des Browsers öffnen' },
          { icon: <PlusSquareIcon />, text: '„Zum Startbildschirm“ wählen' },
        ];
  return (
    <Page
      title={`${APP_NAME} installieren`}
      hint={state === 'asked' ? 'Nur noch ein Klick.' : 'Nur ein paar Klicks.'}
      text={`Auf dem Handy öffnest du ${APP_NAME} als App von deinem ${homeScreen}.`}
      fine={`Schon installiert? Dann öffne „${APP_NAME}“ auf deinem ${homeScreen}.`}
    >
      {state === 'asked' ? (
        <Button size="lg" className="w-full" onPress={() => void openInstallPrompt()}>
          <DownloadSimpleIcon data-icon="inline-start" />
          Installieren
        </Button>
      ) : (
        <Steps
          steps={[...steps, { icon: <SquaresFourIcon />, text: `„${APP_NAME}“ dort öffnen` }]}
        />
      )}
    </Page>
  );
}

/**
 * The website's page on a phone: its sky, name and two words at the top, the panel with round corners
 * over it, as high as there (120px, the user, 2026-12-23); in the panel the order of its mails – title, line in the brand's colours, text, what to
 * do, a line, the small print.
 */
function Page({
  title,
  hint,
  text,
  fine,
  children,
}: {
  title: string;
  hint: string;
  text: string;
  fine?: string;
  children?: ReactNode;
}) {
  const app = useCurrentApp();
  return (
    <div className="relative flex min-h-full flex-col bg-background">
      <title>{appTitle('Installieren | Slider', app)}</title>
      <div aria-hidden className="absolute inset-x-0 top-0 h-40 overflow-hidden">
        <img src={sky} alt="" className="size-full object-cover" />
        {/* Out of the ground at the top, as the website's: the browser's bar has the same colour. */}
        <div className="absolute inset-0 bg-linear-to-b from-background via-background/40 to-transparent" />
      </div>
      <header className="relative flex h-[120px] flex-col gap-3 px-4 pt-4">
        <span className="flex items-center gap-4 text-2xl font-bold">
          <LogoMark width={32} />
          {APP_NAME}
        </span>
        <p className="flex justify-center gap-3 text-2xl">
          <span className="font-bold">Web</span> App
        </p>
      </header>
      <main className="relative flex flex-1 flex-col gap-8 rounded-t-4xl bg-background px-6 pt-8 pb-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl">{title}</h1>
          <p className="brand-ink w-fit">{hint}</p>
          <p className="pt-4 text-foreground/70">{text}</p>
        </div>
        {children}
        {fine && (
          <>
            <Separator />
            <p className="text-sm text-muted-foreground">{fine}</p>
          </>
        )}
      </main>
    </div>
  );
}

interface Step {
  icon: ReactNode;
  text: string;
}

/** The steps in one grey box, as the mails' facts: their order at the left, what to look for right. */
function Steps({ steps }: { steps: Step[] }) {
  return (
    <ItemGroup className="gap-0 rounded-2xl bg-muted p-2">
      {steps.map(({ icon, text }, index) => (
        <Item key={text} role="listitem">
          <ItemMedia className="text-muted-foreground tabular-nums">{index + 1}</ItemMedia>
          <ItemContent>
            <ItemTitle>{text}</ItemTitle>
          </ItemContent>
          <ItemMedia variant="icon">{icon}</ItemMedia>
        </Item>
      ))}
    </ItemGroup>
  );
}
