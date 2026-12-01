import {
  composedParts,
  behindPictureOf,
  drawnPictureOf,
  type EditableElement,
  type FillLayer,
  type SlideLayers,
} from '@slider/shared';
import { Fragment, type CSSProperties } from 'react';
import { liveLayerStyle, PT_PER_CM, type Frame } from './css';
import { ElementView } from './ElementView';
import { RasterItem } from './RasterItem';
import { LiveElementView } from './render';
import { SlideGround, SlideGroundContext, type SlideGroundValue } from './SlideGround';

/** What a slide is drawn from: the model of one slide and the pictures of its parts. */
export interface StaticSlideProps {
  /** The slide's elements, bottom first (a group's parts are drawn each). */
  elements: readonly EditableElement[];
  /**
   * Its parts (`compose`): the slide without its elements, a stand-in picture for each element the
   * browser does not draw.
   */
  layers: SlideLayers;
  /** The slides' size in centimetres. */
  pageSize: { width: number; height: number };
  /** The slide's own background, if it has one (none: its master's). */
  backgroundFills?: readonly FillLayer[] | null;
  /**
   * What its master shows on it, bottom first (`EditableSlide.masterElements`): drawn under its
   * elements like them where the layers have them apart (`layers.masterLayers`).
   */
  masterElements?: readonly EditableElement[];
  /** Its master's background as the browser draws it (`EditableSlide.masterFills`). */
  masterFills?: readonly FillLayer[] | null;
  /** Where a picture of the file (`Pictures/…`) is read: picture elements, picture fills. */
  pictureUrl: (src: string) => string;
  /**
   * Where each element was when its picture was drawn, if not where it is now (pictures of an
   * earlier step): placed from there to where it is.
   */
  drawnAt?: ReadonlyMap<string, Frame>;
}

const FILL: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/**
 * One slide drawn as Bearbeiten and Prüfen draw it settled (`SlideCompositor` in apps/web, with
 * nothing being edited): its ground – the picture of the slide without its elements over the
 * browser's ({@link MasterGround}) –, then what its master shows on it and its elements bottom
 * first, what the browser draws whole (`paint`) from the model, the others as a stand-in picture
 * each with their live text over it. Fills its positioned parent at the slide's aspect.
 */
export function StaticSlide({
  elements,
  layers,
  pageSize,
  backgroundFills,
  masterElements,
  masterFills,
  pictureUrl,
  drawnAt,
}: StaticSlideProps) {
  const aspect = pageSize.height > 0 ? pageSize.width / pageSize.height : 16 / 9;
  const pageWidthPt = pageSize.width * PT_PER_CM;
  const byId = new Map(
    [...(layers.masterLayers ?? []), ...layers.layers].map((layer) => [layer.elementId, layer]),
  );
  // The master's parts apart only where the layers are (else its picture is in `background`).
  const parts = [
    ...(layers.masterLayers ? composedParts(masterElements ?? []) : []),
    ...composedParts(elements),
  ];
  const ground = backgroundFills ?? [];
  const ownGround = ground.some((layer) => layer.visible);
  const { masterShapes } = layers;
  const masterGround = !ownGround ? layers.masterGround : undefined;
  const drawsGround = !!masterShapes && (ownGround || !!masterGround);
  // What a shape filled with the slide's ground shows (`GroundCut`).
  const groundValue: SlideGroundValue = {
    fills: ownGround ? ground : (masterFills ?? (layers.masterGround ? null : [])),
    ...(layers.masterGround && { picture: layers.masterGround }),
    aspect,
    pictureUrl,
  };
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
        {layers.masterLayers ? (
          <MasterGround
            layers={layers}
            backgroundFills={ground}
            masterFills={masterFills}
            aspect={aspect}
            pictureUrl={pictureUrl}
          />
        ) : drawsGround && masterShapes ? (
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
            {/* Drawn for this very background, over the browser's. */}
            <img src={layers.background} alt="" style={FILL} />
          </>
        ) : (
          <img src={layers.background} alt="" style={FILL} />
        )}
      </div>
      <SlideGroundContext value={groundValue}>
        {parts.map((element) => {
          if (element.paint) {
            return (
              <ElementView
                key={element.id}
                pageAspect={aspect}
                pageWidthPt={pageWidthPt}
                element={element}
                live={element.live}
                paint={element.paint}
                src={drawnPictureOf(element) ? pictureUrl(drawnPictureOf(element)!) : undefined}
                behindSrc={
                  behindPictureOf(element) ? pictureUrl(behindPictureOf(element)!) : undefined
                }
                pictureOf={pictureUrl}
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
      </SlideGroundContext>
    </div>
  );
}

/**
 * A slide's ground where its master's shapes are parts of their own (`layers.masterLayers`): the
 * browser's – its master's background, its own over that – under the picture of the ground alone
 * (`background`; see-through where composed, `plainParts` in the API).
 */
export function MasterGround({
  layers,
  backgroundFills,
  masterFills,
  aspect,
  pictureUrl,
  settled = true,
}: {
  layers: Pick<SlideLayers, 'background' | 'masterGround'>;
  backgroundFills: readonly FillLayer[];
  masterFills?: readonly FillLayer[] | null;
  aspect: number;
  pictureUrl: (src: string) => string;
  /** The ground's picture over it (not while its own background changes). */
  settled?: boolean;
}) {
  const own = backgroundFills.some((layer) => layer.visible);
  return (
    <>
      {!own && layers.masterGround && <img src={layers.masterGround} alt="" style={FILL} />}
      {!own && masterFills && masterFills.length > 0 && (
        <SlideGround fills={masterFills} aspect={aspect} pictureUrl={pictureUrl} />
      )}
      {own && <SlideGround fills={backgroundFills} aspect={aspect} pictureUrl={pictureUrl} />}
      {settled && <img src={layers.background} alt="" style={FILL} />}
    </>
  );
}
