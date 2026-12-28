import type { ReactNode } from 'react';
import {
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  PlusSquareIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import { BRAND_NAME } from '@slider/shared';
import { appTitle } from '@/lib/app';
import { asksToInstall, openInstallPrompt, useInstallState, type Phone } from '@/lib/install';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Item, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Separator } from '@/components/ui/separator';
import sky from '../assets/sky.webp';
import { SafariSteps } from './SafariSteps';
import { t } from '@/lib/i18n';

/**
 * The way to install the web app on this phone: a button for Android's own dialog where the browser
 * has one (the user, 2026-12-23) – with the steps by hand once it was tapped too early –, else the
 * steps (an iPhone lets no page install itself). It looks like the website and its mails,
 * where people come from (the user, 2026-12-23), not like the office.
 */
export function InstallPage({ phone }: { phone: Phone }) {
  const state = useInstallState();
  const asks = phone === 'android' && asksToInstall();
  const homeScreen = phone === 'iphone' ? t('Home-Bildschirm') : t('Startbildschirm');
  if (state === 'installed')
    return (
      <Page
        title={t('{{brandName}} ist installiert', { brandName: BRAND_NAME })}
        hint={t('Alles bereit.')}
        text={t('Öffne „{{brandName}}“ auf deinem {{homeScreen}}.', {
          brandName: BRAND_NAME,
          homeScreen,
        })}
      />
    );
  return (
    <Page
      title={t('{{brandName}} installieren', { brandName: BRAND_NAME })}
      hint={asks ? t('Nur noch ein Klick.') : t('Nur ein paar Klicks.')}
      fine={t('Schon installiert? Dann öffne „{{brandName}}“ auf deinem {{homeScreen}}.', {
        brandName: BRAND_NAME,
        homeScreen,
      })}
    >
      {asks && (
        <Button size="lg" className="w-full" onPress={() => void openInstallPrompt()}>
          <DownloadSimpleIcon data-icon="inline-start" />
          {t('Installieren')}
        </Button>
      )}
      {asks && state === 'wanted' && (
        <p role="status" className="text-foreground/70">
          {t(
            'Dein Browser braucht noch etwa eine halbe Minute. Tippe dann noch einmal, oder installiere über das Menü:',
          )}
        </p>
      )}
      {phone === 'iphone' ? (
        <SafariSteps appName={BRAND_NAME} />
      ) : asks && state !== 'wanted' ? null : (
        <Steps
          steps={[
            { icon: <DotsThreeVerticalIcon />, text: t('Menü des Browsers öffnen') },
            { icon: <PlusSquareIcon />, text: t('„Zum Startbildschirm“ wählen') },
            {
              icon: <SquaresFourIcon />,
              text: t('„{{brandName}}“ dort öffnen', { brandName: BRAND_NAME }),
            },
          ]}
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
  text?: string;
  fine?: string;
  children?: ReactNode;
}) {
  return (
    <div className="relative flex min-h-full flex-col bg-background">
      <title>{appTitle(t('Installieren | Slider'))}</title>
      <div aria-hidden className="absolute inset-x-0 top-0 h-40 overflow-hidden">
        <img src={sky} alt="" className="size-full object-cover" />
        {/* Out of the ground at the top, as the website's: the browser's bar has the same colour. */}
        <div className="absolute inset-0 bg-linear-to-b from-background via-background/40 to-transparent" />
      </div>
      <header className="relative flex h-[120px] flex-col gap-[27px] px-4 pt-[16px]">
        <span className="flex h-[32px] items-center gap-4 text-[24px] font-bold">
          <LogoMark width={32} />
          {BRAND_NAME}
        </span>
        <p className="flex justify-center gap-4 text-2xl leading-8">
          <span className="font-bold">{t('Web')}</span> {t('App')}
        </p>
      </header>
      <main className="relative flex flex-1 flex-col gap-8 rounded-t-4xl bg-background px-6 pt-8 pb-12">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl">{title}</h1>
          <p className="brand-ink w-fit">{hint}</p>
          {text && <p className="pt-4 text-foreground/70">{text}</p>}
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

/** Android's steps in one grey box, as the mails' facts: their order at the left, what to look for right. */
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
