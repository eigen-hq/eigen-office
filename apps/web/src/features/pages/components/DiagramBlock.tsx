import { pageSchema } from '@slider/shared/page';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { useEffect, useMemo, useState } from 'react';
import { cn, Icon } from '@/ui';
import { diagramFromMermaid } from '../lib/diagram/convert';
import { layoutDiagram, type Placed } from '../lib/diagram/layout';
import { isFlowchart, parseDiagram, type Diagram } from '../lib/diagram/parse';
import { DiagramView, MIN_SCALE } from './DiagramView';
import { usePageHost } from './PageHost';
import { useBlockPick } from './useBlockPick';

/*
 * A ```mermaid flowchart on a page (as agents and other tools write them), drawn – not edited
 * here: picked by a click, „In Diagramm umwandeln“ makes it a diagram of its own (a Cloud file,
 * drawn in the editor) that takes its place on the page.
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
    if (typeof document === 'undefined' || !document.fonts) return;
    let alive = true;
    void document.fonts.ready.then(() => alive && setTick((value) => value + 1));
    return () => {
      alive = false;
    };
  }, []);
  return tick;
}

export function DiagramBlock({ text }: { text: string }) {
  const { editable, picked, pick, replace } = useBlockPick();
  const host = usePageHost();
  const fonts = useFontsReady();
  const body = bodyOf(text);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `fonts` re-measures once the face is in.
  const drawn = useMemo(() => draw(body), [body, fonts]);
  const [turning, setTurning] = useState(false);

  if ('error' in drawn) {
    return (
      <div className={cn('page-diagram', picked && 'page-picked')} onClick={pick}>
        <p className="page-diagram-problem">
          <Icon name="warning" size={16} />
          {drawn.line !== null ? `Zeile ${drawn.line + 1}: ` : ''}
          {drawn.error}
        </p>
        <pre className="page-raw-text">{body}</pre>
      </div>
    );
  }

  const title = drawn.diagram.title;
  const turn = async () => {
    if (!host.createDiagram || turning) return;
    setTurning(true);
    // A title as long as a file's name may be (the front matter's may be longer).
    const name = title?.trim().slice(0, 200) || 'Diagramm';
    const file = await host.createDiagram(name, diagramFromMermaid(drawn.diagram));
    setTurning(false);
    if (!file) return;
    // It stays picked as what it now is.
    replace(pageSchema.nodes.diagramEmbed!.create({ target: file.id, name: file.name }));
  };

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
          <DiagramView placed={drawn.placed} label={title ?? 'Diagramm'} />
        </div>
      </div>
      {editable && picked && host.createDiagram && (
        <div className="page-diagram-bar" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="page-diagram-tool"
            disabled={turning}
            onClick={() => void turn()}
          >
            <Icon name="accountTree" size={16} />
            In Diagramm umwandeln
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A flowchart pasted into a ```mermaid code block is drawn at once – as the file shows it when
 * opened again. One still being typed stays code until it draws something. Only for what is typed
 * here (never the others' updates, nor the page as it opens: each browser would turn it at once).
 */
export const diagramTurn = (typed: (tr: import('@tiptap/pm/state').Transaction) => boolean) =>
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
          pageSchema.nodes.rawBlock!.create({
            text: `\`\`\`mermaid\n${turn.code}\n\`\`\``,
            raw: 'diagram',
          }),
        );
      }
      return tr;
    },
  });
