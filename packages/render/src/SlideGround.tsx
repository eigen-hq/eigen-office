import type { EditableElement, FillLayer } from '@slider/shared';
import { createContext, useContext, type CSSProperties } from 'react';
import { gradientBackground } from './gradient';
import { filledBackground, usePictureAspect } from './picture-aspect';

/** How a picture layer fills the slide, as CSS. */
const FIT: Record<string, string> = {
  fill: 'center / cover no-repeat',
  fit: 'center / contain no-repeat',
  stretch: 'center / 100% 100% no-repeat',
  tile: 'top left / auto repeat',
};

/**
 * A layer as a CSS background of a slide of `aspect` (width / height): a picture filling it cut
 * to its part („Ausschnitt“, `coverCrop`) as the picture of the layers is baked (`bakeFills`).
 */
function layerCss(
  layer: FillLayer,
  aspect: number,
  url: string | null,
  pictureAspect: number | null,
): string {
  if (layer.type === 'solid') return layer.color;
  if (layer.type === 'gradient') return gradientBackground(layer, aspect);
  if (layer.fit === 'fill') return filledBackground(url!, pictureAspect, aspect, layer.focus);
  return `${FIT[layer.fit] ?? FIT.fill} url("${url}")`;
}

function GroundLayer({
  layer,
  aspect,
  pictureUrl,
}: {
  layer: FillLayer;
  aspect: number;
  pictureUrl: (src: string) => string;
}) {
  const url = layer.type === 'image' ? pictureUrl(layer.src) : null;
  const pictureAspect = usePictureAspect(
    layer.type === 'image' && layer.fit === 'fill' ? url : null,
  );
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: layerCss(layer, aspect, url, pictureAspect),
        opacity: layer.opacity,
      }}
    />
  );
}

/**
 * A slide's own background drawn by the browser (the per-element editor, `SlideCompositor`): its
 * layers bottom first on white – as Impress draws a page never see-through. Context-free, so
 * `live-parity --compose` draws exactly this.
 */
export function SlideGround({
  fills,
  aspect,
  pictureUrl,
}: {
  fills: readonly FillLayer[];
  /** The slide's width over its height. */
  aspect: number;
  /** A picture layer's address (`Pictures/…` or an upload's id). */
  pictureUrl: (src: string) => string;
}) {
  return (
    <div
      aria-hidden
      data-compose-ground=""
      style={{ position: 'absolute', inset: 0, background: '#ffffff' }}
    >
      {fills.map((layer, index) =>
        layer.visible ? (
          <GroundLayer key={index} layer={layer} aspect={aspect} pictureUrl={pictureUrl} />
        ) : null,
      )}
    </div>
  );
}

/**
 * The slide's ground where its elements are drawn – its own background, else its master's, as
 * the browser draws them (`fills`), else the picture of the master's (`picture`): what a shape
 * filled with the slide's background shows (`ElementPaint.slideGround`).
 */
export interface SlideGroundValue {
  fills: readonly FillLayer[] | null;
  picture?: string;
  aspect: number;
  pictureUrl: (src: string) => string;
}

export const SlideGroundContext = createContext<SlideGroundValue | null>(null);

/**
 * A shape's area filled with the slide's ground (Impress's „Folienhintergrund“ fill): the whole
 * slide's ground laid where it is on the slide – never turned or slanted with the shape –, cut to
 * the shape (`clip`: its turned box and outline). Without a ground known: white, as Impress's
 * page.
 */
export function GroundCut({ element, clip }: { element: EditableElement; clip: CSSProperties }) {
  const ground = useContext(SlideGroundContext);
  const { x, y, w, h } = element.bbox;
  if (!(w > 0) || !(h > 0)) return null;
  const share = (value: number) => `${value * 100}%`;
  const skew = element.paint?.skew;
  // Back from the box's turn and slant, round the box's middle.
  const back = [skew && `skewX(${-skew}deg)`, element.rotation && `rotate(${-element.rotation}deg)`]
    .filter(Boolean)
    .join(' ');
  return (
    <div aria-hidden data-compose-gradient="ground" style={clip}>
      <div
        style={{
          position: 'absolute',
          left: share(-x / w),
          top: share(-y / h),
          width: share(1 / w),
          height: share(1 / h),
          transformOrigin: `${share(x + w / 2)} ${share(y + h / 2)}`,
          ...(back && { transform: back }),
        }}
      >
        {ground?.fills ? (
          <SlideGround fills={ground.fills} aspect={ground.aspect} pictureUrl={ground.pictureUrl} />
        ) : (
          <div style={{ position: 'absolute', inset: 0, background: '#ffffff' }}>
            {ground?.picture && (
              <img
                src={ground.picture}
                alt=""
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A shape's fill layers not baked into one picture yet (`ElementPaint.layers`) drawn by the
 * browser bottom first over its box (`clip`: its turned box and outline), as `bakeFills` paints
 * them – a picture's by the slide's addresses (`SlideGroundContext`), left out without them.
 */
export function LayersCut({
  fills,
  aspect,
  clip,
}: {
  fills: readonly FillLayer[];
  /** The box's width over its height. */
  aspect: number;
  clip: CSSProperties;
}) {
  const pictureUrl = useContext(SlideGroundContext)?.pictureUrl;
  return (
    <div aria-hidden data-compose-gradient="layers" style={clip}>
      {fills.map((layer, index) =>
        layer.visible && (layer.type !== 'image' || pictureUrl) ? (
          <GroundLayer
            key={index}
            layer={layer}
            aspect={aspect}
            pictureUrl={pictureUrl ?? String}
          />
        ) : null,
      )}
    </div>
  );
}
