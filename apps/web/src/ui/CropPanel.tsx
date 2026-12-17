import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  centreFree,
  clampCrop,
  pictureBox,
  startCrop,
  zoomCrop,
  zoomRange,
  type Crop,
} from "@/lib/image-crop";
import { GUIDE_COLORS } from "@/lib/palette";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { PopoverScope } from "./Popover";
import { SidePanel, SidePanelHeader } from "./SidePanel";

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
 * show below as they will look. „Übernehmen“
 * hands the crop over and closes; Esc, ✕ or „Abbrechen“ close it, nothing kept.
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
  image: HTMLImageElement;
  /** A round mark (an avatar): the stage round too. */
  round?: boolean;
  /** Never smaller than the frame – for marks that can't be see-through (photos). */
  cover?: boolean;
  /** The marks as they will look: `picture` fills each one's frame. */
  preview: (picture: ReactNode) => ReactNode;
  /** Where the focus goes back to when the panel closes. */
  returnFocusTo: RefObject<HTMLElement | null>;
  onApply: (crop: Crop) => void;
  onClose: () => void;
}) {
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const [crop, setCrop] = useState(() => startCrop(width, height));
  const range = zoomRange(width, height, cover);
  const panelRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    side: number;
    from: Crop;
  } | null>(null);
  // The middles the dragged picture is caught on: their lines show while it is.
  const [caught, setCaught] = useState({ x: false, y: false });
  const filling = startCrop(width, height);
  const filled = crop.zoom === filling.zoom && crop.x === 0 && crop.y === 0;
  const titleId = useId();

  const close = () => {
    returnFocusTo.current?.focus();
    onClose();
  };
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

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
        zoomCrop(
          width,
          height,
          now,
          now.zoom * Math.exp(-event.deltaY * 0.002),
          cover,
          at,
        ),
      );
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [width, height, cover]);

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
    else if (event.key === "+" || event.key === "=")
      setCrop(zoomCrop(width, height, crop, crop.zoom * 1.1, cover));
    else if (event.key === "-")
      setCrop(zoomCrop(width, height, crop, crop.zoom / 1.1, cover));
    else return;
    event.preventDefault();
  };

  return createPortal(
    // Escape and a press beside it close it, nothing kept; Tab goes round in it (React Aria).
    <PopoverScope
      popover={{ isOpen: true, onClose: close, returnFocus: false }}
    >
      <SidePanel ref={panelRef} aria-labelledby={titleId} data-crop-panel>
        <SidePanelHeader gap="sm">
          <div className="flex items-center gap-2">
            <Icon name="crop" size={20} className="shrink-0 text-fg-muted" />
            <h2
              id={titleId}
              className="min-w-0 flex-1 truncate text-base font-semibold text-fg"
            >
              {title}
            </h2>
            <IconButton
              icon="close"
              label="Schließen (Esc)"
              size="sm"
              onClick={close}
            />
          </div>
          <p className="text-xs leading-4 text-fg-subtle">
            Bild ziehen, mit dem Mausrad oder dem Regler zoomen.
          </p>
        </SidePanelHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-4 pb-6">
          <div
            ref={stageRef}
            role="img"
            aria-label="Ausschnitt – Pfeiltasten verschieben, + und − zoomen"
            tabIndex={0}
            className="relative aspect-square w-full cursor-grab touch-none overflow-hidden bg-surface-3 outline-none focus-visible:ring-2 focus-visible:ring-focus active:cursor-grabbing"
            style={{ borderRadius: round ? "50%" : "18.75%" }}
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
          <div className="flex items-center gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-3 text-sm text-fg">
              Zoom
              <input
                type="range"
                min={range.min}
                max={range.max}
                step="any"
                value={crop.zoom}
                onChange={(event) =>
                  setCrop(
                    zoomCrop(
                      width,
                      height,
                      crop,
                      Number(event.target.value),
                      cover,
                    ),
                  )
                }
                className="min-w-0 flex-1 accent-fg"
              />
            </label>
            <Button
              variant="secondary"
              size="sm"
              disabled={filled}
              title="Füllt den Rahmen, mittig"
              onClick={() => setCrop(filling)}
            >
              Füllen
            </Button>
          </div>
          <section className="flex flex-col gap-2" aria-label="Vorschau">
            <h3 className="text-xs font-medium text-fg-subtle">Vorschau</h3>
            <div className="flex items-center gap-4">
              {preview(<CropView image={image} crop={crop} />)}
            </div>
          </section>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              Abbrechen
            </Button>
            <Button
              icon="check"
              onClick={() => {
                returnFocusTo.current?.focus();
                onApply(crop);
              }}
            >
              Übernehmen
            </Button>
          </div>
        </div>
      </SidePanel>
    </PopoverScope>,
    document.body,
  );
}
