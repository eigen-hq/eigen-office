import { isFlowchart } from '@slider/shared/page';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { layoutDiagram, type Placed } from '../lib/diagram/layout';
import { parseDiagram, type Diagram } from '../lib/diagram/parse';
import { DiagramView, MIN_SCALE } from './DiagramView';
import { useBlockPick } from './useBlockPick';
import { WarningIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/*
 * A ```mermaid flowchart on a page (as agents and other tools write them): drawn, not edited
 * here; picked by a click like any block.
 */

/** The fence's lines around the diagram's text. */
function bodyOf(text: string): string {
  const lines = text.split('\n');
  const last = lines.at(-1)?.trim() ?? '';
  const closed = lines.length > 1 && /^[`~]{3,}$/.test(last);
  return lines.slice(1, closed ? -1 : undefined).join('\n');
}

type Drawn = { diagram: Diagram; placed: Placed } | { error: string; line: number | null };

function draw(body: string): Drawn {
  const parsed = parseDiagram(body);
  if ('error' in parsed) return parsed;
  return { diagram: parsed.diagram, placed: layoutDiagram(parsed.diagram) };
}

/** Bumps once the page's face is loaded: measured before, the boxes would not fit their words. */
function useFontsReady(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!document.fonts) return;
    let alive = true;
    void document.fonts.ready.then(() => alive && setTick((value) => value + 1));
    return () => {
      alive = false;
    };
  }, []);
  return tick;
}

export function DiagramBlock({ text }: { text: string }) {
  const { picked, pick } = useBlockPick();
  const fonts = useFontsReady();
  const body = bodyOf(text);
  // `fonts` re-measures once the face is in.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => draw(body), [body, fonts]);

  if ('error' in drawn) {
    return (
      <div className={cn('page-diagram', picked && 'page-picked')} onClick={pick}>
        <p className="page-diagram-problem">
          <WarningIcon className="size-4 shrink-0" />
          {drawn.line !== null ? t('Zeile {{value}}: ', { value: drawn.line + 1 }) : ''}
          {drawn.error}
        </p>
        <pre className="page-raw-text">{body}</pre>
      </div>
    );
  }

  const title = drawn.diagram.title;

  return (
    <div className={cn('page-diagram', picked && 'page-picked')} onClick={pick}>
      {title && <p className="page-diagram-title">{title}</p>}
      <div className="page-diagram-scroll">
        <div
          className="page-diagram-canvas"
          style={{
            width: drawn.placed.width,
            minWidth: Math.round(drawn.placed.width * MIN_SCALE),
          }}
        >
          <DiagramView placed={drawn.placed} label={title ?? t('Diagramm')} />
        </div>
      </div>
    </div>
  );
}

/**
 * A flowchart pasted into a ```mermaid code block is drawn at once – as the file shows it when
 * opened again. One still being typed stays code until it draws something. Only for what is typed
 * here (never the others' updates, nor the page as it opens: each browser would turn it at once).
 */
export const diagramTurn = (typed: (tr: Transaction) => boolean) =>
  new Plugin({
    key: new PluginKey('page-diagram-turn'),
    appendTransaction(trs, _old, state) {
      if (!trs.some((tr) => tr.docChanged && typed(tr))) return null;
      const turns: { from: number; to: number; code: string }[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name !== 'codeBlock') return node.isBlock && node.type.name !== 'paragraph';
        if (String(node.attrs.language ?? '').toLowerCase() !== 'mermaid') return false;
        const code = node.textContent;
        if (!isFlowchart(code)) return false;
        const parsed = parseDiagram(code);
        if ('error' in parsed || parsed.diagram.edges.length === 0) return false;
        turns.push({ from: pos, to: pos + node.nodeSize, code });
        return false;
      });
      if (turns.length === 0) return null;
      const tr = state.tr;
      for (const turn of turns.reverse()) {
        tr.replaceWith(
          turn.from,
          turn.to,
          state.schema.nodes.rawBlock!.create({
            text: `\`\`\`mermaid\n${turn.code}\n\`\`\``,
            raw: 'diagram',
          }),
        );
      }
      return tr;
    },
  });
