import type { PointerEvent } from 'react';
import { withChildren, type EditableElement, type ElementLink } from '@slider/shared';

/** Where a click on a linked element goes: a slide of the deck or a step through the show. */
export type ShowJump = Exclude<ElementLink, { url: string }>;

/** Only the web and mail open from a show (the model keeps nothing else, `links.ts`). */
const OPENS = /^(?:https?:|mailto:)/i;

/**
 * The slide's elements that link somewhere (`EditableElement.link`: a hyperlink around a shape, a
 * click action), clickable over the slide where they lie – a web or mail address opens beside the
 * show, a slide or step goes there (`onJump`). Place it over the slide's own box exactly. A click
 * on one does not step the show on.
 */
export function ShowLinkLayer({
  elements,
  onJump,
}: {
  elements: readonly EditableElement[];
  onJump: (jump: ShowJump) => void;
}) {
  const linked = withChildren(elements).filter((element) => element.link);
  if (linked.length === 0) return null;
  // Neither the show's step nor a box drawn on the slide.
  const keep = (event: PointerEvent) => event.stopPropagation();
  return (
    <div className="pointer-events-none absolute inset-0 z-4">
      {linked.map((element) => {
        const link = element.link!;
        const label = element.alt ?? element.name;
        const style = {
          left: `${element.bbox.x * 100}%`,
          top: `${element.bbox.y * 100}%`,
          width: `${element.bbox.w * 100}%`,
          height: `${element.bbox.h * 100}%`,
          transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        };
        const className = 'pointer-events-auto absolute cursor-pointer';
        if ('url' in link)
          return OPENS.test(link.url) ? (
            <a
              key={element.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label || link.url}
              className={className}
              style={style}
              onPointerDown={keep}
              onPointerUp={keep}
            />
          ) : null;
        return (
          <button
            key={element.id}
            type="button"
            aria-label={label || 'Folie'}
            className={className}
            style={style}
            onPointerDown={keep}
            onPointerUp={keep}
            onClick={() => onJump(link)}
          />
        );
      })}
    </div>
  );
}
