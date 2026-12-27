import { useEffect, useRef } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { cn } from '@/lib/utils';

/** Held this long (ms) it films. */
const HOLD_MS = 400;

/*
 * shadcn has no camera's shutter: React Aria's Button, a white circle without a ring around it (the
 * user, 2026-12-27) – the finger has a little more room than is seen. Pressed it
 * takes a photo, held it films till the finger lifts – wherever that is by then.
 */
function ShutterButton({
  className,
  onPhoto,
  onHold,
  onLetGo,
  isFilming = false,
  isDisabled = false,
}: {
  className?: string;
  onPhoto: () => void;
  onHold: () => void;
  onLetGo: () => void;
  isFilming?: boolean;
  isDisabled?: boolean;
}) {
  const held = useRef(false);
  const end = useRef<(() => void) | null>(null);
  useEffect(() => () => end.current?.(), []);
  return (
    <ButtonPrimitive
      data-slot="shutter-button"
      aria-label="Foto machen, halten für Video"
      isDisabled={isDisabled}
      onPressStart={({ pointerType }) => {
        held.current = false;
        if (pointerType === 'keyboard' || pointerType === 'virtual') return;
        const timer = window.setTimeout(() => {
          held.current = true;
          onHold();
        }, HOLD_MS);
        const lift = () => {
          end.current = null;
          window.clearTimeout(timer);
          window.removeEventListener('pointerup', lift, true);
          window.removeEventListener('pointercancel', lift, true);
          if (held.current) onLetGo();
        };
        window.addEventListener('pointerup', lift, true);
        window.addEventListener('pointercancel', lift, true);
        end.current = lift;
      }}
      onPress={() => {
        if (!held.current) onPhoto();
      }}
      className={cn(
        // `touch-none`: the finger neither scrolls nor pulls the sheet down while it films.
        'group/shutter-button flex size-18 shrink-0 touch-none items-center justify-center rounded-full ring-ring/50 outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] disabled:opacity-50',
        className,
      )}
    >
      <span
        data-filming={isFilming || undefined}
        className="size-14 rounded-full bg-white transition-[scale,background-color] group-data-pressed/shutter-button:scale-90 data-filming:bg-red-500"
      />
    </ButtonPrimitive>
  );
}

export { ShutterButton };
