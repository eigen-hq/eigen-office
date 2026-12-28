import { useRef, useState } from 'react';
import {
  ArrowRightIcon,
  CameraRotateIcon,
  ImageIcon,
  LockSimpleIcon,
  ScreencastIcon,
  XIcon,
} from '@phosphor-icons/react';
import { usePanelSlide, usePanelStay, usePanelSwipe, WayHint } from '@/components/motion';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DrawerHandle } from '@/components/ui/drawer-handle';
import { FileTrigger } from '@/components/ui/file-trigger';
import { ShutterButton } from '@/components/ui/shutter-button';
import { useInKeyboardPlace } from '@/hooks/use-screen-keyboard';
import { formatDuration } from '@/lib/format';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useCamera } from './media/useCamera';
import { t } from '@/lib/i18n';

const fail = (why: string) => showToast(why, 'danger');

/**
 * The camera in the keyboard's place, right under the chat's field, the conversation still there over
 * it (the user, 2026-12-25: as Claude's app): a photo pressed, a video held, both on the message at
 * once – it stays open for the next. It closes by its ✕, pulled down – the chat comes along under the
 * finger –, or as the keyboard takes its place. In a `PanelPresence`.
 */
export function CameraTray({
  onFiles,
  onClose,
  onSystem,
  onScreen,
}: {
  onFiles: (files: File[]) => void;
  onClose: () => void;
  /** Refused here: the phone's own camera, which needs no leave. */
  onSystem: () => void;
  /** The screen instead, with oneself or without (`RecorderPanel`) – where the browser can. */
  onScreen?: () => void;
}) {
  const tray = useRef<HTMLElement>(null);
  const there = usePanelStay(tray);
  const slide = usePanelSlide('bottom');
  const { height, arrived, onPull } = useInKeyboardPlace(tray, there, onClose);
  usePanelSwipe(tray, { side: 'bottom', there, onClose, onPull });
  const { video, ready, refused, mirrored, filmedMs, photo, film, cut, turn } = useCamera(
    there,
    arrived,
    {
      onFile: (file) => onFiles([file]),
      onFail: fail,
    },
  );
  const filming = filmedMs !== null;
  const lock = useRef<HTMLSpanElement>(null);
  const [locked, setLocked] = useState(false);
  /** The shutter is on the lock: no arrow needs to say where that is. */
  const [reached, setReached] = useState(false);
  return (
    <aside
      ref={tray}
      aria-label={t('Kamera')}
      data-exiting={there ? undefined : ''}
      inert={!there}
      style={{ ...slide.style, height }}
      className={cn('fixed inset-x-0 bottom-0 z-30', slide.className)}
    >
      {/* Dark in both themes: its buttons stand on a picture. To the screen's edges, as a keyboard;
          only the buttons keep clear of its foot. */}
      <div className="dark relative size-full overflow-hidden rounded-t-4xl bg-black text-foreground shadow-lg">
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          className={cn('absolute inset-0 size-full object-cover', mirrored && '-scale-x-100')}
        />
        <DrawerHandle
          aria-label={t('Kamera schließen')}
          onPress={onClose}
          className="absolute inset-x-0 top-0 [&>span]:bg-white/80"
        />
        {refused !== null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-16 text-center text-sm">
            <p role="alert">{refused}</p>
            <Button variant="secondary" onPress={onSystem}>
              {t('Kamera des Telefons öffnen')}
            </Button>
          </div>
        )}
        {filming && (
          <Badge
            variant="secondary"
            className="absolute top-6 left-1/2 -translate-x-1/2 tabular-nums"
          >
            {formatDuration(filmedMs)}
          </Badge>
        )}
        {!filming && (
          <>
            <Button
              variant="secondary"
              size="icon-lg"
              aria-label={t('Schließen')}
              onPress={onClose}
              className="absolute top-3 left-4 rounded-full"
            >
              <XIcon />
            </Button>
            {refused === null && (
              <Button
                variant="secondary"
                size="icon-lg"
                aria-label={t('Kamera wechseln')}
                isDisabled={!ready}
                onPress={turn}
                className="absolute top-3 right-4 rounded-full"
              >
                <CameraRotateIcon />
              </Button>
            )}
            <FileTrigger accept={['image/*', 'video/*']} multiple onFiles={onFiles}>
              <Button
                variant="secondary"
                size="icon-lg"
                aria-label={t('Aus der Galerie')}
                className="absolute bottom-[calc(var(--bottom-nav-gap)+1.5rem)] left-4 rounded-full"
              >
                <ImageIcon />
              </Button>
            </FileTrigger>
            {onScreen && (
              <Button
                variant="secondary"
                size="icon-lg"
                aria-label={t('Bildschirm aufnehmen')}
                onPress={onScreen}
                className="absolute right-4 bottom-[calc(var(--bottom-nav-gap)+1.5rem)] rounded-full"
              >
                <ScreencastIcon />
              </Button>
            )}
          </>
        )}
        {/* No button: the shutter is slid onto it. */}
        {filming && !locked && (
          <div className="absolute right-4 bottom-[calc(var(--bottom-nav-gap)+1.5rem)] left-[calc(50%+2.25rem)] flex items-center gap-2">
            <WayHint className={cn('flex-1', reached && 'invisible')}>
              {/* White, on a white picture seen by its shadow alone. */}
              <ArrowRightIcon className="drop-shadow-[0_0_2px_rgb(0_0_0/0.8)]" />
            </WayHint>
            <span
              ref={lock}
              aria-hidden
              className={cn(
                buttonVariants({ variant: 'secondary', size: 'icon-lg' }),
                'rounded-full',
              )}
            >
              <LockSimpleIcon />
            </span>
          </div>
        )}
        {refused === null && (
          <ShutterButton
            isDisabled={!ready}
            isFilming={filming}
            onPhoto={photo}
            isLocked={locked}
            lock={lock}
            onLock={() => setLocked(true)}
            onReach={setReached}
            onHold={() => {
              setLocked(false);
              setReached(false);
              film();
            }}
            onLetGo={cut}
            className="absolute bottom-[calc(var(--bottom-nav-gap)+0.5rem)] left-1/2 -translate-x-1/2"
          />
        )}
      </div>
    </aside>
  );
}
