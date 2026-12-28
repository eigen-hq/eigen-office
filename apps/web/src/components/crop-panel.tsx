import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import {
  centreFree,
  clampCrop,
  pictureBox,
  startCrop,
  zoomCrop,
  zoomRange,
  type Crop,
} from '@/lib/image-crop';
import { GUIDE_COLORS } from '@/lib/palette';
import { Slider } from '@/components/ui/slider';
import { MenuPanel } from '@/components/menu-panel';
import { Button } from '@/components/ui/button';
import { PanelBody, PanelFact, PanelFoot, PanelSection } from '@/components/panel';
import { PAGE_ROW_INSET, twoRowsClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { CheckIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** The picture as `crop` shows it, filling its (clipping) frame – the stage's and every preview's. */
function CropView({ image, crop }: { image: HTMLImageElement; crop: Crop }) {
  const box = pictureBox(image.naturalWidth, image.naturalHeight, crop, 100);
  return (
    <span className="relative block size-full overflow-hidden">
      <img
        src={image.src}
        alt=""
        draggable={false}
        className="absolute max-w-none select-none"
        style={{
          left: `${box.left}%`,
          top: `${box.top}%`,
          width: `${box.width}%`,
          height: `${box.height}%`,
        }}
      />
    </span>
  );
}

/** How near (px) the picture's middle comes to the frame's before it is caught there. */
const SNAP_PX = 8;

/**
 * Choosing the part of a picture a square or round mark shows (a workspace's logo, one's own
 * picture), in the side panel right after it is picked: drag it, zoom with the wheel, the slider
 * or + / −, the arrow keys move it; dragged, its middle is caught on the frame's middles (the line
 * shown, as the editor's). „Füllen“ puts it back filling the frame, centred. The marks it makes
 * show below as they will look. „Übernehmen“ hands the crop over and closes, and so does a press
 * beside it or another panel taking its place (the user, 2026-12-22); Esc, ✕ or „Abbrechen“ close
 * it, nothing kept. It stands in its place always, open with an `image` – so it slides out as every
 * side panel.
 */
export function CropPanel({
  title,
  image,
  round = false,
  cover = false,
  preview,
  returnFocusTo,
  onApply,
  onClose,
}: {
  title: string;
  /** The picture to cut; `null`: closed. */
  image: HTMLImageElement | null;
  /** A round mark (an avatar): the stage round too. */
  round?: boolean;
  /** Never smaller than the frame – for marks that can't be see-through (photos). */
  cover?: boolean;
  /** The marks as they will look: `picture` fills each one's frame. */
  preview: (picture: ReactNode) => ReactNode;
  /** Where the focus goes back to, where that is not what had it as the panel opened. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  onApply: (crop: Crop) => void;
  onClose: () => void;
}) {
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0 });
  // Another picture starts anew.
  const [cutting, setCutting] = useState<HTMLImageElement | null>(null);
  if (image && image !== cutting) {
    setCutting(image);
    setCrop(startCrop(image.naturalWidth, image.naturalHeight));
  }
  const back = () => returnFocusTo?.current?.focus();
  return (
    <MenuPanel
      open={image !== null}
      onClose={onClose}
      onLeave={() => onApply(crop)}
      returnFocusTo={returnFocusTo}
      title={title}
      description={t('Bild ziehen, mit dem Mausrad oder dem Regler zoomen.')}
    >
      {image && (
        <CropBody
          key={image.src}
          image={image}
          crop={crop}
          setCrop={setCrop}
          round={round}
          cover={cover}
          preview={preview}
          onCancel={() => {
            back();
            onClose();
          }}
          onApply={() => {
            back();
            onApply(crop);
          }}
        />
      )}
    </MenuPanel>
  );
}

/** What stands in the panel: the stage, the zoom, the marks as they will look, the two buttons. */
function CropBody({
  image,
  crop,
  setCrop,
  round,
  cover,
  preview,
  onCancel,
  onApply,
}: {
  image: HTMLImageElement;
  crop: Crop;
  setCrop: Dispatch<SetStateAction<Crop>>;
  round: boolean;
  cover: boolean;
  preview: (picture: ReactNode) => ReactNode;
  onCancel: () => void;
  onApply: () => void;
}) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const range = zoomRange(width, height, cover);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; side: number; from: Crop } | null>(null);
  // The middles the dragged picture is caught on: their lines show while it is.
  const [caught, setCaught] = useState({ x: false, y: false });
  const filling = startCrop(width, height);
  const filled = crop.zoom === filling.zoom && crop.x === 0 && crop.y === 0;

  // The wheel zooms about the pointer – listened to by hand: React's is passive, the page would
  // scroll along.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      const at = {
        x: (event.clientX - rect.left) / rect.width - 0.5,
        y: (event.clientY - rect.top) / rect.height - 0.5,
      };
      setCrop((now) =>
        zoomCrop(width, height, now, now.zoom * Math.exp(-event.deltaY * 0.002), cover, at),
      );
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [width, height, cover, setCrop]);

  const move = (x: number, y: number, from = crop) =>
    setCrop(clampCrop(width, height, { ...from, x, y }, cover));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const side = event.currentTarget.getBoundingClientRect().width;
    drag.current = { x: event.clientX, y: event.clientY, side, from: crop };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const x = start.from.x + (event.clientX - start.x) / start.side;
    const y = start.from.y + (event.clientY - start.y) / start.side;
    // Only a way the picture can move at all: one that fills it across shows no line.
    const free = centreFree(width, height, start.from.zoom);
    const near = SNAP_PX / start.side;
    const onX = free.x > 0 && Math.abs(x) < near;
    const onY = free.y > 0 && Math.abs(y) < near;
    setCaught({ x: onX, y: onY });
    move(onX ? 0 : x, onY ? 0 : y, start.from);
  };
  const letGo = () => {
    drag.current = null;
    setCaught({ x: false, y: false });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.01;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    if (arrow) move(crop.x + arrow[0], crop.y + arrow[1]);
    else if (event.key === '+' || event.key === '=')
      setCrop(zoomCrop(width, height, crop, crop.zoom * 1.1, cover));
    else if (event.key === '-') setCrop(zoomCrop(width, height, crop, crop.zoom / 1.1, cover));
    else return;
    event.preventDefault();
  };

  return (
    <>
      <PanelBody>
        <div
          ref={stageRef}
          role="img"
          aria-label={t('Ausschnitt – Pfeiltasten verschieben, + und − zoomen')}
          tabIndex={0}
          className="relative mx-auto aspect-square w-full max-w-sm shrink-0 cursor-grab touch-none overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing"
          style={{ borderRadius: round ? '50%' : '18.75%' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyDown={onKeyDown}
        >
          <CropView image={image} crop={crop} />
          {caught.x && (
            <span
              data-caught-line="x"
              className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2"
              style={{ background: GUIDE_COLORS.guide }}
            />
          )}
          {caught.y && (
            <span
              data-caught-line="y"
              className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2"
              style={{ background: GUIDE_COLORS.guide }}
            />
          )}
        </div>
        <PanelFact label={t('Zoom')} control>
          <Slider
            aria-label={t('Zoom')}
            minValue={range.min}
            maxValue={range.max}
            step={(range.max - range.min) / 1000}
            value={crop.zoom}
            onChange={(zoom) => setCrop(zoomCrop(width, height, crop, zoom, cover))}
            className="w-auto min-w-0 flex-1"
          />
          <Button
            variant="ghost"
            isDisabled={filled}
            title={t('Füllt den Rahmen, mittig')}
            onPress={() => setCrop(filling)}
          >
            {t('Füllen')}
          </Button>
        </PanelFact>
        <PanelSection title={t('Vorschau')}>
          {/* The largest mark, one's own picture at 64px, is two rows high. */}
          <div className={cn('flex items-center gap-4', twoRowsClass, PAGE_ROW_INSET)}>
            {preview(<CropView image={image} crop={crop} />)}
          </div>
        </PanelSection>
      </PanelBody>
      <PanelFoot>
        <Button variant="ghost" className="ml-auto" onPress={onCancel}>
          {t('Abbrechen')}
        </Button>
        <Button onPress={onApply}>
          <CheckIcon data-icon="inline-start" />
          {t('Übernehmen')}
        </Button>
      </PanelFoot>
    </>
  );
}
