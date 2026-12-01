import type { EmbeddedObject, EmbeddedObjectKind, MathNode } from '@slider/shared';
import { createElement, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { u } from '../css';
import { ChartView } from './ChartView';

/*
 * An embedded object (`ElementPaint.object`) in its frame's box: a chart drawn from its data, the
 * file's picture of it, a formula as MathML, or a neutral placeholder naming what it is.
 */

const PLACEHOLDER_LABEL: Record<EmbeddedObjectKind, string> = {
  chart: 'Diagramm',
  formula: 'Formel',
  ole: 'Eingebettetes Objekt',
  scene: '3D-Szene',
  object: 'Eingebettetes Objekt',
  picture: 'Bild',
};

export function ObjectView({
  object,
  src,
  style,
  id,
}: {
  object: EmbeddedObject;
  /** The picture's URL (`object.type === 'picture'`, resolved like every picture of the file). */
  src?: string;
  /** The frame's box on the slide. */
  style: CSSProperties;
  id: string;
}) {
  const box = { 'data-compose-outline': 'object', 'data-object-element': id, style };
  switch (object.type) {
    case 'chart':
      return (
        <div {...box}>
          <ChartView chart={object.chart} />
        </div>
      );
    case 'picture':
      // The replacement stretched over the frame, as Impress draws it.
      return src ? (
        <div {...box}>
          <img
            src={src}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'fill',
            }}
          />
        </div>
      ) : null;
    case 'formula':
      return (
        <div {...box}>
          <Formula math={object.math} size={object.size} />
        </div>
      );
    case 'placeholder':
      return (
        <div {...box}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              background: 'rgba(128, 128, 128, 0.08)',
              border: `${u(0.75)} dashed rgba(128, 128, 128, 0.55)`,
              color: 'rgba(90, 90, 90, 0.9)',
              fontFamily: 'Liberation Sans, Arial, sans-serif',
              fontSize: u(10),
              boxSizing: 'border-box',
            }}
          >
            {PLACEHOLDER_LABEL[object.kind]}
          </div>
        </div>
      );
  }
}

/** A formula drawn by the browser (MathML Core), centred in the frame and shrunk to fit it. */
function Formula({ math, size }: { math: MathNode; size: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = frame.current;
    const content = inner.current;
    if (!outer || !content) return;
    const fit = () => {
      content.style.transform = '';
      const scale = Math.min(
        1,
        outer.clientWidth / Math.max(1, content.scrollWidth),
        outer.clientHeight / Math.max(1, content.scrollHeight),
      );
      content.style.transform = scale < 1 ? `scale(${scale})` : '';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    return () => observer.disconnect();
  }, [math]);
  return (
    <div
      ref={frame}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        fontSize: u(size),
        color: '#000000',
      }}
    >
      <div ref={inner} style={{ transformOrigin: 'center', whiteSpace: 'nowrap' }}>
        {mathElement(math, 'm')}
      </div>
    </div>
  );
}

/** The formula's tree as React elements – only the whitelisted ones `readFormula` kept. */
function mathElement(node: MathNode, key: string): ReactNode {
  return createElement(
    node.tag,
    { key, ...node.attributes, ...(node.tag === 'math' && { display: 'block' }) },
    ...node.children.map((child, i) =>
      typeof child === 'string' ? child : mathElement(child, `${key}.${i}`),
    ),
  );
}
