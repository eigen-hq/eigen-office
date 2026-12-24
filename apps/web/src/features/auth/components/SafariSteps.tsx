import { useState, type ReactNode } from 'react';
import Autoplay from 'embla-carousel-autoplay';
import { useReducedMotion } from 'motion/react';
import {
  ArrowClockwiseIcon,
  BookmarkSimpleIcon,
  BookOpenIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CopyIcon,
  DotsThreeIcon,
  ExportIcon,
  EyeglassesIcon,
  FileMagnifyingGlassIcon,
  FilesIcon,
  ListIcon,
  PlusSquareIcon,
  RowsIcon,
  StarIcon,
  type Icon,
} from '@phosphor-icons/react';
import { menuBehindDots } from '@/lib/install';
import { cn } from '@/lib/utils';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import sky from '../assets/sky.webp';

/** What is not to be tapped stands back. */
const BACK = 'opacity-35';
/** Safari's glass: its bar and its menu. */
const GLASS = 'bg-white shadow-[0_4px_20px_rgb(0_0_0/0.12)] dark:bg-white/15';

/**
 * The way to the home screen on an iPhone, a card per tap as the website shows such things. They go
 * round by themselves (the user, 2026-12-23) and can be swiped. Each has the piece of the screen as
 * it looks there (Safari's at 85%, measured in iOS 26's simulator; iOS 27's bar and menu after
 * screenshots; its German words out of iOS), in our icons. Pictures only: nothing in them can be
 * pressed, and a screen reader hears the sentence.
 */
export function SafariSteps({ appName }: { appName: string }) {
  const still = useReducedMotion();
  const dots = menuBehindDots(navigator.userAgent);
  // A finger on them holds them; let go, they go on.
  const [autoplay] = useState(() => Autoplay({ delay: 3000, stopOnInteraction: false }));
  return (
    <Carousel
      aria-label="Schritte"
      opts={{ loop: true, align: besideEdge }}
      plugins={still ? [] : [autoplay]}
      className="-mx-6"
    >
      <CarouselContent className="ml-0">
        <Step text={dots ? 'Tippe auf die drei Punkte.' : 'Tippe auf die drei Striche.'}>
          <Bar dots={dots} />
        </Step>
        <Step text="Wähle „Teilen“.">
          <Menu dots={dots} />
        </Step>
        <Step text="Tippe auf „Mehr anzeigen“.">
          <Sheet />
        </Step>
        <Step text="Wähle „Zum Home-Bildschirm“.">
          <List />
        </Step>
        <Step text="Tippe auf „Hinzufügen“.">
          <Form appName={appName} />
        </Step>
        <Step text={`Öffne „${appName}“ dort.`}>
          <HomeScreen appName={appName} />
        </Step>
      </CarouselContent>
    </Carousel>
  );
}

/**
 * Where the card shown stands: level with the text over it. The row reaches to the screen's edges, the
 * text begins `px-6` in, and half of that is the card's own room to the one before (`pl-3`).
 */
const besideEdge = () => 0.75 * parseFloat(getComputedStyle(document.documentElement).fontSize);

function Step({ text, children }: { text: string; children: ReactNode }) {
  return (
    <CarouselItem className="flex basis-auto pl-3">
      <div className="flex w-[min(290px,82vw)] flex-col gap-3 rounded-4xl bg-muted p-[12px]">
        <p className="px-[12px] pt-3 text-[16px]">{text}</p>
        <div
          aria-hidden
          className="relative mt-auto h-[152px] overflow-hidden rounded-3xl bg-background font-[system-ui] text-[15px] leading-tight"
        >
          {children}
        </div>
      </div>
    </CarouselItem>
  );
}

/** Safari's bar at the bottom of the screen: the menu at the left in the address, up to iOS 26 beside it. */
function Bar({ dots }: { dots: boolean }) {
  const round = 'flex size-[41px] shrink-0 items-center justify-center rounded-full';
  return (
    <div className="absolute inset-x-3 bottom-4 flex gap-1.5">
      <span className={cn(round, GLASS, BACK)}>
        <CaretLeftIcon size={20} />
      </span>
      <span
        className={cn(
          'flex h-[41px] min-w-0 flex-1 items-center gap-1 rounded-full px-3',
          GLASS,
          dots && BACK,
        )}
      >
        {dots ? (
          <RowsIcon size={17} className="shrink-0" />
        ) : (
          <ListIcon size={20} weight="bold" className="shrink-0" />
        )}
        <span className={cn('flex-1 truncate text-center', !dots && BACK)}>
          {window.location.hostname}
        </span>
        <ArrowClockwiseIcon size={17} className={cn('shrink-0', !dots && BACK)} />
      </span>
      {dots ? (
        <span className={cn(round, GLASS)}>
          <DotsThreeIcon size={26} weight="bold" />
        </span>
      ) : (
        <span className={cn(round, GLASS, BACK)}>
          <CopyIcon size={21} className="-scale-x-100" />
        </span>
      )}
    </div>
  );
}

/** The menu that opens, cut off below its first entries: since iOS 27 so narrow that they break. */
function Menu({ dots }: { dots: boolean }) {
  return (
    <div
      className={cn(
        'absolute top-4 flex flex-col rounded-t-[29px] pt-2 pb-8',
        dots ? 'right-3 left-5' : 'inset-x-[26px]',
        GLASS,
      )}
    >
      <MenuRow icon={ExportIcon} text="Teilen" />
      <MenuRow icon={BookmarkSimpleIcon} text="Zu Lesezeichen hinzufügen" back breaks={!dots} />
      <MenuRow icon={BookOpenIcon} text="Lesezeichen hinzufügen zu …" back breaks={!dots} />
    </div>
  );
}

function MenuRow({
  icon: RowIcon,
  text,
  back,
  breaks,
}: {
  icon: Icon;
  text: string;
  back?: boolean;
  breaks?: boolean;
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-3 px-5',
        breaks ? 'h-[55px]' : 'h-[38px]',
        back && BACK,
      )}
    >
      <RowIcon size={19} className="shrink-0" />
      <span className={cn(!breaks && 'truncate')}>{text}</span>
    </span>
  );
}

/** The share sheet's lower end: its row of round buttons. */
function Sheet() {
  return (
    <div className="absolute inset-x-0 top-0 px-2">
      <div className="mx-1 h-5 border-b" />
      <div className="flex pt-4">
        <SheetButton icon={FilesIcon} text="Kopieren" back />
        <SheetButton icon={BookmarkSimpleIcon} text="Zu Lesezeichen hinzufügen" back />
        <SheetButton icon={EyeglassesIcon} text="Zur Leseliste hinzufügen" back />
        <SheetButton icon={CaretDownIcon} text="Mehr anzeigen" />
      </div>
    </div>
  );
}

function SheetButton({
  icon: ButtonIcon,
  text,
  back,
}: {
  icon: Icon;
  text: string;
  back?: boolean;
}) {
  return (
    <span className={cn('flex min-w-0 flex-1 flex-col items-center gap-1.5', back && BACK)}>
      <span className="flex size-[54px] items-center justify-center rounded-full bg-black/10 dark:bg-white/15">
        <ButtonIcon size={27} />
      </span>
      <span className="line-clamp-2 text-center text-[10px]">{text}</span>
    </span>
  );
}

/** The sheet unfolded: its list, the entry last in its group. */
function List() {
  return (
    <div className="absolute inset-x-3 bottom-4 flex flex-col rounded-b-[22px] bg-black/7 px-4 dark:bg-white/10">
      <ListRow icon={BookOpenIcon} text="Lesezeichen hinzufügen zu …" back />
      <ListRow icon={StarIcon} text="Als Favoriten sichern" back />
      <ListRow icon={FileMagnifyingGlassIcon} text="Auf der Seite suchen" back />
      <ListRow icon={PlusSquareIcon} text="Zum Home-Bildschirm" last />
    </div>
  );
}

function ListRow({
  icon: RowIcon,
  text,
  back,
  last,
}: {
  icon: Icon;
  text: string;
  back?: boolean;
  last?: boolean;
}) {
  return (
    <span className="flex h-[42px] items-center gap-2.5">
      <RowIcon size={21} className={cn('shrink-0', back && BACK)} />
      <span className={cn('flex h-full min-w-0 flex-1 items-center', !last && 'border-b')}>
        <span className={cn('truncate', back && BACK)}>{text}</span>
      </span>
    </span>
  );
}

/** The question for the name, its button in iOS' blue. */
function Form({ appName }: { appName: string }) {
  return (
    <div className="absolute inset-0 flex flex-col gap-3 bg-black/8 dark:bg-white/5">
      <div className="flex items-center gap-2 pt-4 pr-3 pl-4">
        <span className={cn('flex-1 truncate font-semibold', BACK)}>Zum Home-Bildschirm</span>
        <span className="rounded-full bg-[#0088ff] px-3.5 py-2.5 font-semibold text-white">
          Hinzufügen
        </span>
      </div>
      <div className="flex items-center gap-3 bg-white px-4 py-3 *:opacity-35 dark:bg-white/10">
        <AppIcon size={50} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="border-b pb-2">{appName}</span>
          <span className="truncate pt-2 text-muted-foreground">{window.location.host}</span>
        </span>
      </div>
    </div>
  );
}

/** The home screen with the new icon among others. */
function HomeScreen({ appName }: { appName: string }) {
  const other = 'size-[52px] rounded-[13px] bg-white/45';
  return (
    <div className="absolute inset-0">
      <img src={sky} alt="" className="absolute size-full object-cover object-top" />
      <div className="relative grid grid-cols-4 justify-items-center gap-y-6 px-2 pt-4">
        <span className={other} />
        <span className={other} />
        <span className="flex h-[52px] flex-col items-center gap-1">
          <AppIcon size={52} />
          <span className="text-[11px] font-medium text-white [text-shadow:0_0_3px_rgb(0_0_0/0.5)]">
            {appName}
          </span>
        </span>
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} className={other} />
        ))}
      </div>
    </div>
  );
}

/** Our icon as the home screen has it. */
function AppIcon({ size }: { size: number }) {
  return (
    <img
      src="/apple-touch-icon.png"
      alt=""
      width={size}
      height={size}
      className="shrink-0"
      style={{ borderRadius: size * 0.235 }}
    />
  );
}
