import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { RawKind } from '@slider/shared/page';
import { useBlockPick } from './useBlockPick';
import { Textarea } from '@/components/ui/textarea';

/** A table's rows as cells: the line under the head left out, `\|` a bar in a cell. */
export function tableRows(text: string): string[][] {
  return text
    .split('\n')
    .filter((line, index) => index !== 1 && line.trim() !== '')
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim().replace(/\\\|/g, '|')),
    );
}

/**
 * What the page keeps as it is written: a table drawn as one, anything else (HTML, a reference)
 * as its text. On a page one may change a double click opens its Markdown to type into, in its place.
 */
export function RawBlock({ text, raw }: { text: string; raw: RawKind }) {
  const { editable, picked, pick, setAttrs, remove } = useBlockPick();
  const [typing, setTyping] = useState<string | null>(null);

  const done = () => {
    if (typing === null) return;
    const next = typing;
    setTyping(null);
    if (next === text) return;
    if (next.trim() === '') remove();
    else setAttrs({ text: next });
  };

  if (editable && typing !== null) {
    return (
      <Textarea
        autoResize
        variant="bare"
        rows={1}
        autoFocus
        value={typing}
        aria-label="Markdown"
        className="page-raw-field"
        onChange={(event) => setTyping(event.target.value)}
        onBlur={done}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (
            event.key === 'Escape' ||
            (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
          ) {
            event.preventDefault();
            done();
          }
        }}
      />
    );
  }

  const rows = raw === 'table' ? tableRows(text) : null;
  return (
    <div
      className={cn('page-raw', picked && 'page-picked')}
      onClick={pick}
      onDoubleClick={() => editable && setTyping(text)}
      title={editable ? 'Doppelklick: als Markdown bearbeiten' : undefined}
    >
      {rows ? (
        <table className="page-table">
          <thead>
            <tr>
              {rows[0]?.map((cell, index) => (
                <th key={index}>{cell}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(1).map((row, index) => (
              <tr key={index}>
                {row.map((cell, column) => (
                  <td key={column}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <pre className="page-raw-text">{text}</pre>
      )}
    </div>
  );
}
