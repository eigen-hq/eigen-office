import type { EditableElement, FillLayer, SlideLayers } from '@slider/shared';
import { Fragment, type CSSProperties } from 'react';
import { liveLayerStyle, PT_PER_CM, type Frame } from './css';
import { ElementView } from './ElementView';
import { RasterItem } from './RasterItem';
import { LiveElementView } from './render';
import { SlideGround } from './SlideGround';

/** What a slide is drawn from: the model of one slide and LibreOffice's pictures of its parts. */
export interface StaticSlideProps {
  /** The slide's elements, bottom first (a group's parts are drawn each). */
  elements: readonly EditableElement[];
  /** Its parts as LibreOffice drew them (`compose`): the slide without its elements, each element. */
  layers: SlideLayers;
  /** The slides' size in centimetres. */
  pageSize: { width: number; height: number };
  /** The slide's own background, if it has one (none: its master's). */
  backgroundFills?: readonly FillLayer[] | null;
  /** Where a picture of the file (`Pictures/…`) is read: picture elements, picture fills. */
  pictureUrl: (src: string) => string;
  /**
   * Where each element was when its picture was drawn, if not where it is now (pictures of an
   * earlier step): placed from there to where it is.
   */
  drawnAt?: ReadonlyMap<string, Frame>;
}

const FILL: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/** Each element as drawn: a group by its parts. */
const partsOf = (elements: readonly EditableElement[]): EditableElement[] =>
  elements.flatMap((element) => (element.children ? partsOf(element.children) : [element]));

/**
 * One slide drawn as Bearbeiten and Prüfen draw it settled (`SlideCompositor` in apps/web, with
 * nothing being edited): LibreOffice's slide without its elements – or the slide's own
 * background by the browser under its master's shapes –, then the elements bottom first, what
 * the browser draws whole (`paint`) from the model, the others as LibreOffice's picture of each
 * with their live text over it. Fills its positioned parent at the slide's aspect.
 */
export function StaticSlide({
  elements,
  layers,
  pageSize,
  backgroundFills,
  pictureUrl,
  drawnAt,
}: StaticSlideProps) {
  const aspect = pageSize.height > 0 ? pageSize.width / pageSize.height : 16 / 9;
  const pageWidthPt = pageSize.width * PT_PER_CM;
  const byId = new Map(layers.layers.map((layer) => [layer.elementId, layer]));
  const ground = backgroundFills ?? [];
  const ownGround = ground.some((layer) => layer.visible);
  const { masterShapes } = layers;
  const masterGround = !ownGround ? layers.masterGround : undefined;
  const drawsGround = !!masterShapes && (ownGround || !!masterGround);
  return (
    <div
      aria-hidden
      data-static-slide=""
      style={{
        ...liveLayerStyle(pageWidthPt, pageSize.height * PT_PER_CM),
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        {drawsGround && masterShapes ? (
          <>
            {layers.masterGround && <img src={layers.masterGround} alt="" style={FILL} />}
            {!masterGround && (
              <SlideGround fills={ground} aspect={aspect} pictureUrl={pictureUrl} />
            )}
            {masterShapes.url && masterShapes.box && (
              <img
                src={masterShapes.url}
                alt=""
                style={{
                  position: 'absolute',
                  maxWidth: 'none',
                  left: `${masterShapes.box.x * 100}%`,
                  top: `${masterShapes.box.y * 100}%`,
                  width: `${masterShapes.box.w * 100}%`,
                  height: `${masterShapes.box.h * 100}%`,
                }}
              />
            )}
            {/* Drawn for this very background: LibreOffice's colours over the browser's. */}
            <img src={layers.background} alt="" style={FILL} />
          </>
        ) : (
          <img src={layers.background} alt="" style={FILL} />
        )}
      </div>
      {partsOf(elements).map((element) => {
        if (element.paint) {
          return (
            <ElementView
              key={element.id}
              pageAspect={aspect}
              pageWidthPt={pageWidthPt}
              element={element}
              live={element.live}
              paint={element.paint}
              src={element.picture?.src ? pictureUrl(element.picture.src) : undefined}
            />
          );
        }
        const layer = byId.get(element.id);
        return (
          <Fragment key={element.id}>
            {layer && (
              <RasterItem
                layer={layer}
                element={element}
                from={drawnAt?.get(element.id) ?? element}
                to={element}
                tilt={element.tilt}
              />
            )}
            {element.live && (
              <LiveElementView element={element} live={element.live} textOnly prompt="room" />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
