import type { AiProposal, DeckCreation } from '@slider/shared';
import { useId, type ReactNode } from 'react';
import { useCancelCreation } from '@/lib/api';
import { AI_ICON, Button, cn, Icon, ProgressBar } from '@/ui';
import { useAiAtWork } from '../creation/ai-at-work';
import { useGoToSlide } from '../hooks/useGoToSlide';
import { useViewerData } from '../state/viewer-data';

/*
 * The top of the AI's panel while it works in the deck: who has it doing what, in detail (user
 * 2026-11-30: „so ne auflistung im detail wer grad was macht soll in dem ai sidemenu angezeigt
 * werden“) – the deck it builds from the prompt (what it does now, the outline with the slides
 * done ticked off, „Abbrechen“: the slides built stay), and a row per request someone gave it
 * (their words, the slide, its step), a click going to the slide. On the track the same slides
 * are in its light (`SlideAiLight`). Looks as `AiSessions` at ✨ elsewhere.
 */
export function DeckAiWork() {
  const { creation, requests } = useAiAtWork();
  const headingId = useId();
  if (!creation && requests.length === 0) return null;
  return (
    <section
      aria-labelledby={headingId}
      data-deck-ai-work
      className="flex max-h-[55%] shrink-0 flex-col overflow-y-auto border-b border-hairline px-3 py-2"
    >
      <h3 id={headingId} className="px-2 py-1 text-xs font-medium text-fg-subtle">
        Gerade in Arbeit
      </h3>
      {creation && <CreationWork creation={creation} />}
      {requests.length > 0 && (
        <ul className="flex flex-col">
          {requests.map((request) => (
            <li key={request.id}>
              <RequestRow request={request} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The deck built from the prompt: its step, how far it is, the outline, „Abbrechen“. */
function CreationWork({ creation }: { creation: DeckCreation }) {
  const { deck } = useViewerData();
  const cancel = useCancelCreation(deck.id);
  const goTo = useGoToSlide();
  const outline = creation.outline;
  const total = outline?.length ?? creation.pages ?? 0;
  return (
    <div aria-label="KI erstellt die Präsentation" role="group" className="flex flex-col">
      <div className="flex items-start gap-2.5 px-2 py-1.5">
        <WorkingMark>
          <Icon name={AI_ICON} size={16} />
        </WorkingMark>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body leading-4.5 text-fg">Erstellt die Präsentation</span>
          <span aria-live="polite" className="truncate text-xs text-fg-muted">
            {creation.step ?? 'Arbeitet'}
          </span>
        </span>
        <Button variant="ghost" size="xs" onClick={() => cancel.mutate()}>
          Abbrechen
        </Button>
      </div>
      <div className="px-2 pt-1 pb-2">
        <ProgressBar
          value={outline && total > 0 ? creation.built / total : null}
          label={`${creation.built} von ${total} Folien fertig`}
        />
      </div>
      {outline && (
        <ol aria-label="Gliederung" className="flex flex-col">
          {outline.map((slide, index) => {
            const done = index < creation.built;
            const current = index === creation.built;
            const row = (
              <>
                <span
                  className={cn(
                    'mt-px flex size-4.5 shrink-0 items-center justify-center rounded-full text-tiny tabular-nums',
                    done ? 'text-success' : current ? 'bg-fg text-on-primary' : 'text-fg-subtle',
                  )}
                >
                  {done ? <Icon name="check" size={14} label="Fertig" /> : index + 1}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span
                    className={cn(
                      'truncate text-body leading-4.5',
                      done || current ? 'text-fg' : 'text-fg-muted',
                    )}
                  >
                    {slide.title}
                  </span>
                  <span className="truncate text-xs text-fg-subtle">{slide.message}</span>
                </span>
              </>
            );
            const look = 'flex w-full items-start gap-2.5 rounded-control px-2 py-1.5 text-left';
            return (
              <li key={index} aria-current={current ? 'step' : undefined}>
                {/* A slide done is on the track: a click goes there. */}
                {done ? (
                  <button
                    type="button"
                    onClick={() => goTo(index)}
                    className={cn(look, 'transition-colors hover:bg-hover')}
                  >
                    {row}
                  </button>
                ) : (
                  <div className={cn(look, current && 'bg-surface-2')}>{row}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** A request someone gave the AI: their words, by whom, on which slide, what it does now. */
function RequestRow({ request }: { request: AiProposal }) {
  const { slides, slideIndex } = useViewerData();
  const goTo = useGoToSlide();
  const index = slideIndex.get(request.slideId);
  const slide = index === undefined ? undefined : slides[index];
  const variant = request.commentId === null;
  const where = index === undefined ? null : `${variant ? 'Variante von ' : ''}Folie ${index + 1}`;
  const said = [request.createdByName, where].filter(Boolean).join(' | ');
  return (
    <button
      type="button"
      disabled={index === undefined}
      onClick={() => index !== undefined && goTo(index)}
      className="flex w-full items-start gap-2.5 rounded-control px-2 py-1.5 text-left transition-colors enabled:hover:bg-hover focus-visible:-outline-offset-2"
    >
      <WorkingMark wide>
        {slide ? (
          <img
            src={slide.thumbnailUrl}
            alt=""
            draggable={false}
            className="size-full rounded-[inherit] object-cover"
          />
        ) : (
          <Icon name={AI_ICON} size={16} />
        )}
      </WorkingMark>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body leading-4.5 text-fg">{request.prompt}</span>
        <span className="line-clamp-2 text-xs text-fg-muted">
          {request.progress?.step ?? 'Arbeitet'}
          {said && ` | ${said}`}
        </span>
      </span>
    </button>
  );
}

/** What the row is about, in the AI's light running round it. */
function WorkingMark({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <span
      className={cn(
        'relative mt-px flex h-6 shrink-0 items-center justify-center rounded-control bg-surface-2 text-fg-muted',
        wide ? 'w-10.5' : 'w-6',
      )}
    >
      {children}
      <span
        aria-hidden
        className="ai-rim pointer-events-none absolute -inset-[1.5px] rounded-[inherit]"
      />
    </span>
  );
}
