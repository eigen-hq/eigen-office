import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { useEffect } from 'react';
import {
  isInkFence,
  parseInk,
  setTranscript,
  strokesMark,
  type Ink,
  type InkEntry,
} from '../lib/ink';
import { inkOf, inksOf, setInkText } from '../lib/ink-edit';
import { INK_READ_TAG, inkLines, inkRecognizer, readers } from '../lib/ink-read';
import type { InkKey } from '../lib/pen';
import { typedHere } from './PageNodes';

/*
 * What the handwriting says, kept in its drawing (as Apple's Notes reads it): on a device that
 * reads handwriting itself (`lib/ink-read.ts` – the installed app, Chrome's own), a drawing drawn
 * here is read once the pen rests and its words go into the drawing's `text` line, which the search
 * and the page's AI read. Not an undo step of its own, nothing to see happen. Nothing is sent away
 * for it; where the device cannot read, nothing is read. The others' drawings are theirs to read.
 */

/** How long the pen rests before its drawing is read. */
const REST_MS = 1000;

/** The mark of a drawing's strokes – what its `text` line must carry to be as read. */
const markOf = (ink: Ink) => (ink.strokes.length > 0 ? strokesMark(ink) : '');

const textOf = (key: InkKey) => {
  const ink = inkOf(key);
  return ink ? String(ink.node.attrs.text) : null;
};

export function InkReader({ editor }: { editor: Editor }) {
  useEffect(() => {
    const timers = new Map<InkKey, number>();
    const seen = new Map<InkKey, string>();
    /** A drawing being read: asked again, it waits for that first. */
    const busy = new Map<InkKey, Promise<string | null>>();
    let gone = false;
    let unlisten = () => {};

    void inkRecognizer().then((recognize) => {
      if (!recognize || gone) return;

      /** What the strokes say, line by line. */
      const ask = async (strokes: readonly InkEntry[]): Promise<string | null> => {
        const lines = inkLines(strokes);
        if (lines.length === 0) return '';
        try {
          const said = await recognize(lines);
          return said
            .map((line) => line.trim())
            .filter(Boolean)
            .join('\n');
        } catch {
          return null;
        }
      };

      const later = (key: InkKey, ms: number) => {
        window.clearTimeout(timers.get(key));
        timers.set(
          key,
          window.setTimeout(() => void read(key), ms),
        );
      };

      const readOnce = async (key: InkKey): Promise<string | null> => {
        const text = textOf(key);
        if (text === null) return null;
        const ink = parseInk(text);
        const mark = markOf(ink);
        // Kept as one line (` / ` between its lines): its lines again.
        if ((ink.transcript?.mark ?? '') === mark)
          return (ink.transcript?.text ?? '').split(' / ').join('\n');
        const said = mark ? await ask(ink.strokes) : '';
        if (said === null || gone || editor.isDestroyed) return null;
        const tr = editor.state.tr.setMeta('addToHistory', false).setMeta(INK_READ_TAG, true);
        // Drawn in meanwhile: read again once it rests.
        setInkText(tr, key, (now) =>
          markOf(parseInk(now)) === mark ? setTranscript(now, mark, said) : now,
        );
        if (tr.docChanged) editor.view.dispatch(tr);
        return said;
      };

      const read = async (key: InkKey): Promise<string | null> => {
        window.clearTimeout(timers.get(key));
        timers.delete(key);
        const before = busy.get(key);
        if (before) await before.catch(() => null);
        const run = readOnce(key);
        busy.set(key, run);
        try {
          return await run;
        } finally {
          if (busy.get(key) === run) busy.delete(key);
        }
      };
      const reader = { strokes: ask };
      readers.set(editor, reader);

      /** What stands now is what was opened (or came in): seen, not read. */
      const see = () => {
        for (const { key, node } of inksOf(editor)) seen.set(key, String(node.attrs.text));
      };

      /** Drawings whose words are not (or no longer) as they read – changed where none read them. */
      const readStale = () => {
        for (const { key, node } of inksOf(editor)) {
          const text = String(node.attrs.text);
          if (!isInkFence(text.split('\n'))) continue;
          const ink = parseInk(text);
          if ((ink.transcript?.mark ?? '') !== markOf(ink)) later(key, REST_MS);
        }
      };

      // What was drawn where no one could read it is read once the page is first changed here –
      // opening it writes nothing.
      let checked = false;
      const onTransaction = ({ transaction }: { transaction: Transaction }) => {
        if (!transaction.docChanged) return;
        if (!typedHere(transaction) || transaction.getMeta(INK_READ_TAG) || !editor.isEditable) {
          // The others' strokes (or the words just read): seen as they stand.
          requestAnimationFrame(see);
          return;
        }
        if (!checked) {
          checked = true;
          readStale();
        }
        // Once the views of drawings just put down are drawn (their keys known).
        requestAnimationFrame(() => {
          for (const { key, node } of inksOf(editor)) {
            const text = String(node.attrs.text);
            if (seen.get(key) === text) continue;
            seen.set(key, text);
            if (isInkFence(text.split('\n')) && parseInk(text).strokes.length > 0)
              later(key, REST_MS);
          }
        });
      };
      editor.on('transaction', onTransaction);
      see();
      unlisten = () => {
        editor.off('transaction', onTransaction);
        if (readers.get(editor) === reader) readers.delete(editor);
      };
    });

    return () => {
      gone = true;
      unlisten();
      for (const timer of timers.values()) window.clearTimeout(timer);
    };
  }, [editor]);

  return null;
}
