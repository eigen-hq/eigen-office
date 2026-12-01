import type {
  EditableElement,
  LiveElement,
  LiveParagraph,
  PaintedElement,
  PaintedParagraph,
  PaintedRun,
} from '@slider/shared';
import {
  createContext,
  use,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from 'react';
import {
  DEFAULT_STYLE,
  listLabels,
  listNumber,
  plainParagraph,
  shownText,
} from '@slider/shared/live-text';
import {
  boxCss,
  fontSizeCss,
  layoutSize,
  linedText,
  noWrapCss,
  paragraphCss,
  runEnd,
  strutOf,
  textCss,
  u,
} from './css';
import { fontCss } from './fonts';

/** Where an anchored block lies across its box (`LiveElement.anchored`). */
const ACROSS = { left: 'flex-start', center: 'center', right: 'flex-end' } as const;

/*
 * Live elements as the browser draws them (the live editor): plain components, so the parity
 * check (`scripts/live-parity.ts`) draws exactly what the editor does. Text the editor cannot
 * type is drawn by them too (`PaintedElement`, a live text plus what only drawing knows).
 */

/**
 * The colour automatic letters (`PaintedLetters.auto`) take over what lies under them where
 * Impress picks it so (a table cell's picture, `TableView`); `null`: as read.
 */
export const AutoColor = createContext<string | null>(null);

/** The address of a picture of the file (a picture bullet's, `PaintedParagraph.bullet`). */
export const PictureAddress = createContext<((path: string) => string | undefined) | undefined>(
  undefined,
);

/**
 * What each paragraph's bullet shows ({@link listLabels}) – painted, numbers counted anew where
 * a list item says (`restart`), on from there.
 */
export function paintedLabels(paragraphs: readonly PaintedParagraph[]): (string | null)[] {
  const labels = listLabels(paragraphs);
  if (!paragraphs.some((p) => p.bullet?.restart !== undefined)) return labels;
  // Each level's count, deeper ones dropped where a paragraph of a level above comes.
  const counts: number[] = [];
  return paragraphs.map((paragraph, i) => {
    const bullet = paragraph.bullet;
    counts.length = Math.min(counts.length, paragraph.level + 1);
    if (!bullet?.number) return labels[i] ?? null;
    const before = counts[paragraph.level];
    const n = bullet.restart ?? (before !== undefined ? before + 1 : (bullet.start ?? 1));
    counts[paragraph.level] = n;
    return `${bullet.prefix ?? ''}${listNumber(n, bullet.number)}${bullet.suffix ?? ''}`;
  });
}

/** `label`: what it shows – a number counted over the text (`listLabels`), else its character. */
export function Bullet({
  paragraph,
  label,
}: {
  paragraph: PaintedParagraph;
  label?: string | null;
}) {
  const bullet = paragraph.bullet;
  const pictureOf = use(PictureAddress);
  if (!bullet) return null;
  const strut = strutOf(paragraph);
  // Painted: the file's picture, as high as the text's capitals.
  const picture = bullet.picture && pictureOf?.(bullet.picture);
  return (
    <span
      aria-hidden
      contentEditable={false}
      data-live-bullet=""
      style={{
        display: 'inline-block',
        // A label wider than its room pushes the text on, a little apart (as Impress does).
        minWidth: u(bullet.width),
        boxSizing: 'border-box',
        paddingRight: u(bullet.size * 0.25),
        marginLeft: u(-bullet.width),
        textIndent: 0,
        fontFamily: fontCss(bullet.font ?? strut.font),
        fontSize: fontSizeCss(bullet.size),
        lineHeight: 0,
        color: bullet.color,
        fontWeight: 400,
        fontStyle: 'normal',
        textDecoration: 'none',
        userSelect: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {picture ? (
        <img
          alt=""
          src={picture}
          style={{
            height: `calc(${u(strut.size * 0.7)} * var(--fit-font, 1))`,
            width: 'auto',
            verticalAlign: 'baseline',
          }}
        />
      ) : (
        (label ?? bullet.char)
      )}
    </span>
  );
}

export function RunView({
  run,
  paragraph,
  first = false,
  last = false,
}: {
  run: PaintedRun;
  paragraph: LiveParagraph;
  /** First in its paragraph or after a space: its leading spaces are all kept. */
  first?: boolean;
  /** The paragraph's last run. */
  last?: boolean;
}) {
  // A field shows what it stands for. A tab keeps its stop only where spaces are kept as they are.
  const text = shownText(run);
  const lined = (run.underline || run.strike) && !text.includes('\t');
  const auto = use(AutoColor);
  const shown = lined ? linedText(text, first) : text;
  return (
    <span
      data-live-run=""
      style={{
        ...textCss(run.auto && auto ? { ...run, color: auto } : run, paragraph),
        marginInlineEnd: runEnd(run, last),
        ...(lined ? { whiteSpaceCollapse: 'preserve-breaks' } : {}),
        ...(run.ruby !== undefined && { position: 'relative' }),
      }}
    >
      {run.smallCaps ? smallCaps(shown) : shown}
      {/* Painted: a ruby's annotation centred over its base, half its size, the line as high as
          without (Impress draws none). */}
      {run.ruby !== undefined && (
        <span
          aria-hidden
          data-live-ruby=""
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: '100%',
            fontSize: '50%',
            lineHeight: 1,
            textAlign: 'center',
            whiteSpace: 'nowrap',
            textIndent: 0,
          }}
        >
          {run.ruby}
        </span>
      )}
    </span>
  );
}

/**
 * Small capitals as Impress draws them: its small letters as capitals at 80 % of the size (the
 * browser's own are smaller, and its font's where it has them).
 */
function smallCaps(text: string): ReactNode {
  return text.split(/(\p{Ll}+)/u).map((part, i) =>
    i % 2 ? (
      <span key={i} style={{ fontSize: '80%', textTransform: 'uppercase' }}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** An empty line keeps its height: a character of nothing in the paragraph's mark. */
export function EmptyMark({ paragraph }: { paragraph: LiveParagraph }) {
  return (
    <span data-live-run="" data-live-empty="" style={textCss(paragraph.mark, paragraph)}>
      {'​'}
    </span>
  );
}

export function ParagraphView({
  paragraph,
  first = false,
  label,
}: {
  paragraph: PaintedParagraph;
  first?: boolean;
  label?: string | null;
}) {
  const runs = paragraph.runs.filter((run) => run.text);
  const last = runs.at(-1);
  return (
    <p data-live-paragraph="" style={paragraphCss(paragraph, first)}>
      <Bullet paragraph={paragraph} label={label} />
      {runs.map((run, i) => (
        <RunView
          key={i}
          run={run}
          paragraph={paragraph}
          first={i === 0 || shownText(runs[i - 1]!).endsWith(' ')}
          last={run === last}
        />
      ))}
      {/* A line break at the end opens a line CSS would not show. */}
      {(!last || last.text.endsWith('\n')) && <EmptyMark paragraph={paragraph} />}
    </p>
  );
}

/** Impress centres a line on the box's edge; a hairline (0) is one pixel. */
export function StrokeView({ live }: { live: LiveElement }) {
  if (!live.stroke) return null;
  const width = live.stroke.width > 0 ? u(live.stroke.width) : '1px';
  return (
    <span
      aria-hidden
      style={{
        position: 'absolute',
        inset: `calc(${width} / -2)`,
        border: `${width} solid ${live.stroke.color}`,
        pointerEvents: 'none',
      }}
    />
  );
}

const PROMPT: Record<string, string> = {
  title: 'Titel hinzufügen',
  subtitle: 'Untertitel hinzufügen',
  outline: 'Text hinzufügen',
};

/**
 * What an empty placeholder asks for, greyed, in its own font, size and alignment – where its
 * text would go: its layout's text (typed in a Slider template), else what its kind takes. Only
 * the editor draws it: Prüfen and exports draw an empty placeholder not at all, as Impress.
 */
export function PromptText({
  element,
  live,
  hidden = false,
}: {
  element: Pick<EditableElement, 'role'>;
  live: LiveElement;
  /** Laid out unseen: the box as high as with it. */
  hidden?: boolean;
}) {
  const paragraph = live.paragraphs[0] ?? emptyParagraph(live);
  const lines = (live.prompt ?? PROMPT[element.role ?? ''] ?? 'Text hinzufügen').split('\n');
  return (
    <div
      data-live-prompt=""
      style={{ opacity: 0.45, ...(hidden ? { visibility: 'hidden' as const } : {}) }}
    >
      {lines.map((line, i) => (
        <p key={i} style={paragraphCss(paragraph, i === 0)}>
          <span style={{ marginInlineEnd: runEnd(strutOf(paragraph), true) }}>
            {line || '\u200b'}
          </span>
        </p>
      ))}
    </div>
  );
}

/** The text of a live element, read-only – of a painted one too. */
export function TextView({ live }: { live: PaintedElement }) {
  const labels = paintedLabels(live.paragraphs);
  return (
    <div data-live-text="">
      {live.paragraphs.map((paragraph, i) => (
        <ParagraphView key={i} paragraph={paragraph} first={i === 0} label={labels[i]} />
      ))}
    </div>
  );
}

/**
 * A wrapped text anchored left, centred or right (`LiveElement.anchored`): its block set as wide
 * as its longest line wrapped at the whole width, as Impress lays it out. Self-contained (no
 * imports): `live-parity` runs it in its page by its source.
 */
export function fitAnchored(block: HTMLElement): void {
  const element = block.parentElement;
  if (!element) return;
  const END_ON_PARAGRAPH = '--live-end-on-paragraph'; // `asWideAsText`, here self-contained
  // Measured upright and at the whole width (not the content's: narrower by the spacing a run
  // takes back, `runEnd`, it would wrap the line it measures), the element's turn put aside.
  const turn = element.style.transform;
  element.style.transform = 'none';
  block.style.width = '100%';
  block.style.removeProperty(END_ON_PARAGRAPH);
  const frame = block.getBoundingClientRect();
  const scale = block.offsetWidth > 0 ? frame.width / block.offsetWidth : 1;
  // Each line's inked extent (spaces hanging at its end not), from its characters: as the browser
  // spaces them (`right`) and as Impress does (`spaced`: a run's last character without the
  // spacing its run takes back).
  type Line = { mid: number; half: number; left: number; right: number; spaced: number };
  const lines: (Line & { paragraph: Element | null })[] = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    const run = node.parentElement;
    const end = run && node === run.lastChild ? parseFloat(getComputedStyle(run).marginRight) : 0;
    const paragraph = run?.closest('p') ?? null;
    for (let i = 0; i < text.length; i += 1) {
      if (/\s|\u200b/.test(text[i]!)) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) continue;
      const spaced = r.right + (i === text.length - 1 ? end * scale : 0);
      const mid = (r.top + r.bottom) / 2;
      const line = lines.find((one) => Math.abs(one.mid - mid) < one.half);
      if (line) {
        line.left = Math.min(line.left, r.left);
        line.right = Math.max(line.right, r.right);
        line.spaced = Math.max(line.spaced, spaced);
      } else
        lines.push({ mid, half: r.height / 2, left: r.left, right: r.right, spaced, paragraph });
    }
  }
  // No paragraph wrapped: the block as wide as Impress's, the spacing behind a paragraph's
  // last character taken back by the paragraph (`asWideAsText`) – the browser breaks a line before
  // its run's end margin, so the line would wrap. Wrapped: that would move the lines kept spaced,
  // so as wide as the browser's longest line (Impress's or one spacing wider).
  const single = new Set(lines.map((line) => line.paragraph)).size === lines.length;
  const widest =
    Math.max(0, ...lines.map((line) => (single ? line.spaced : line.right) - line.left)) / scale;
  // A hair over: the longest line must not wrap anew.
  if (widest > 0 && widest < block.offsetWidth) {
    block.style.width = `${widest + 0.5}px`;
    if (single) block.style.setProperty(END_ON_PARAGRAPH, '1');
  }
  element.style.transform = turn;
}

/** Keeps an anchored block fitted (`fitAnchored`) as its box or text changes (typing). */
function useAnchoredFit(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const block = ref.current;
    if (!enabled || !block) return;
    const fit = () => fitAnchored(block);
    fit();
    const resize = new ResizeObserver(fit);
    if (block.parentElement) resize.observe(block.parentElement);
    const mutation = new MutationObserver(fit);
    mutation.observe(block, { subtree: true, childList: true, characterData: true });
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [enabled]);
  return ref;
}

/**
 * Autofit as Impress fits a text that overflows its box (editeng `ScaleContentToFitWindow`):
 * laid out again at each of its steps (font scale, spacing scale) until it fits or the last is
 * taken, its height not counting empty paragraphs at its end. The step is set as CSS variables
 * (`--fit`, `--fit-font`, `--fit-spacing`) that its sizes and spacing scale by (`fontSizeCss`).
 * Self-contained (no imports): `live-parity` can run it in its page by its source.
 */
export function fitShrunk(inner: HTMLElement): void {
  const box = inner.parentElement;
  if (!box) return;
  const levels = [
    [1, 0.9],
    [0.925, 0.9],
    [0.85, 0.9],
    [0.85, 0.8],
    [0.775, 0.8],
    [0.7, 0.8],
    [0.625, 0.8],
    [0.55, 0.8],
    [0.475, 0.8],
    [0.4, 0.8],
    [0.325, 0.8],
    [0.25, 0.8],
  ] as const;
  const style = getComputedStyle(box);
  const room = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const take = (level: readonly [number, number] | undefined) => {
    for (const [name, value] of [
      ['--fit', level ? '1' : ''],
      ['--fit-font', level ? String(level[0]) : ''],
      ['--fit-spacing', level ? String(level[1]) : ''],
    ] as const) {
      if (value) inner.style.setProperty(name, value);
      else inner.style.removeProperty(name);
    }
  };
  const height = () => {
    const paragraphs = [...inner.querySelectorAll<HTMLElement>('p')];
    // Its text without its bullet; an empty line's mark is a zero-width space.
    const blank = (paragraph: HTMLElement) =>
      !(paragraph.textContent ?? '')
        .replace(paragraph.querySelector('[data-live-bullet]')?.textContent ?? '', '')
        .replace(/[\s\u200b]/g, '');
    let empty = 0;
    for (let i = paragraphs.length - 1; i > 0 && blank(paragraphs[i]!); i -= 1) {
      empty += paragraphs[i]!.offsetHeight;
    }
    return inner.offsetHeight - empty;
  };
  take(undefined);
  for (const level of levels) {
    if (room <= 0 || height() <= room + 0.5) break;
    take(level);
  }
}

/**
 * Keeps autofit text fitted (`fitShrunk`), measured anew as the box or the text changes
 * (typing); set on the node directly, so typing does not re-render.
 */
function useShrinkToFit(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const inner = ref.current;
    const box = inner?.parentElement;
    if (!enabled || !inner || !box) return;
    const fit = () => fitShrunk(inner);
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(box);
    const mutation = new MutationObserver(fit);
    mutation.observe(inner, { subtree: true, childList: true, characterData: true });
    // A font come in lays the text out anew.
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      resize.disconnect();
      mutation.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [enabled]);
  return ref;
}

/**
 * Painted text stretched to fill its box (`PaintedElement.stretch`, Impress's „an Rahmen
 * anpassen“): laid out unwrapped, scaled across and down to the room inside the box's padding.
 * Self-contained (no imports): `live-parity` can run it in its page by its source.
 */
export function fitStretched(inner: HTMLElement): void {
  const box = inner.parentElement;
  if (!box) return;
  const style = getComputedStyle(box);
  const across = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const down = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  inner.style.transform = '';
  inner.style.marginBottom = '';
  const { offsetWidth: w, offsetHeight: h } = inner;
  if (w <= 0 || h <= 0 || across <= 0 || down <= 0) return;
  inner.style.transform = `scale(${across / w}, ${down / h})`;
  inner.style.marginBottom = `${down - h}px`;
}

/** Keeps stretched text fitted (`fitStretched`) as its box changes or a font comes in. */
function useStretchToFit(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const inner = ref.current;
    if (!enabled || !inner?.parentElement) return;
    const fit = () => fitStretched(inner);
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(inner.parentElement);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      resize.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [enabled]);
  return ref;
}

/**
 * Painted text turned in its box (`PaintedElement.rotate`, counter-clockwise): laid out in the
 * box as it stands, turned round its middle – as Impress turns a custom shape's text (probed R9:
 * wrapped at the box's width, running out of it turned).
 */
function Turned({
  element,
  live,
  children,
}: {
  element: EditableElement;
  live: PaintedElement;
  children: ReactNode;
}) {
  const { w, h } = element.bbox;
  return (
    <div
      data-live-turned=""
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: `${w * 100}cqw`,
        height: `calc(${h} * var(--page-h))`,
        boxSizing: 'border-box',
        padding: `${u(live.padding.top)} ${u(live.padding.right)} ${u(live.padding.bottom)} ${u(live.padding.left)}`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: TURNED_JUSTIFY[live.verticalAlign],
        transform: `translate(-50%, -50%) rotate(${-(live.rotate ?? 0)}deg)`,
      }}
    >
      {children}
    </div>
  );
}

const TURNED_JUSTIFY = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;

/**
 * One live element. `prompt`: an empty placeholder shows what to type (`PromptText`) – `'room'`:
 * laid out unseen (the prompt layer draws it), `'alone'`: the prompt, nothing of its shape.
 * `children` replace the text (the inline editor). `textOnly`: just the text, its shape drawn
 * apart (`ElementView`'s outline, a stand-in) – an empty placeholder's fill and border excepted,
 * drawn here until it holds text (Impress draws an empty placeholder not at all).
 */
export function LiveElementView({
  element,
  live,
  prompt = false,
  textOnly = false,
  children,
  style,
  under,
  ref,
}: {
  element: EditableElement;
  live: PaintedElement;
  prompt?: boolean | 'room' | 'alone';
  textOnly?: boolean;
  children?: ReactNode;
  style?: CSSProperties;
  /** Drawn over the whole box under its text (a growing box's dashes, gradient, effects). */
  under?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const empty = live.placeholder && !children;
  const shrink = live.shrink === true && !live.autoGrow;
  const fitRef = useShrinkToFit(shrink);
  const stretchRef = useStretchToFit(!!live.stretch);
  const content = empty
    ? prompt && <PromptText element={element} live={live} hidden={prompt === 'room'} />
    : (children ?? <TextView live={live} />);
  const shapeShown = prompt !== 'alone' && (!textOnly || live.placeholder);
  const anchorRef = useAnchoredFit(!!live.anchored && !shrink);
  const laid = live.stretch ? (
    <div
      ref={stretchRef}
      data-live-stretch=""
      style={{ width: 'max-content', alignSelf: 'flex-start', transformOrigin: '0 0' }}
    >
      {content}
    </div>
  ) : live.noWrap ? (
    <div data-live-nowrap="" style={noWrapCss(live.noWrap)}>
      {content}
    </div>
  ) : live.anchored ? (
    <div
      ref={anchorRef}
      data-live-anchored=""
      style={{ alignSelf: ACROSS[live.anchored], maxWidth: '100%', flexShrink: 0 }}
    >
      {content}
    </div>
  ) : (
    content
  );
  return (
    <div
      ref={ref}
      data-live-element={element.id}
      style={{
        ...boxCss(element, live, !shapeShown),
        ...(under ? { isolation: 'isolate' } : {}),
        ...style,
      }}
    >
      {under && (
        <div
          aria-hidden
          style={{ position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none' }}
        >
          {under}
        </div>
      )}
      {shapeShown && <StrokeView live={live} />}
      {shrink ? (
        <div ref={fitRef} data-live-fit="" style={{ flexShrink: 0 }}>
          {content}
        </div>
      ) : live.rotate ? (
        <Turned element={element} live={live}>
          {laid}
        </Turned>
      ) : (
        laid
      )}
    </div>
  );
}

const emptyParagraph = (live: LiveElement): LiveParagraph =>
  plainParagraph(live.paragraphs[0]?.mark ?? DEFAULT_STYLE);
