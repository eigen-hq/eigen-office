import {
  lazy,
  Suspense,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { isTextTarget } from '@/lib/dom';
import { cn } from '@/lib/utils';
import { whenIdle } from '@/lib/when-idle';
import { TEXTAREA_CONTROL } from '../lib/field';
import type { RichField as Field, RichFieldHandle } from './RichField';

/*
 * `RichField` loaded on its own: Lexical stays out of the app's first chunk (the AI's side panel
 * holds a message field everywhere). Fetched once the page stands (at once where a field shows), so
 * it is there by the time one types; until then its text stands where it will be, and a focus asked for meanwhile
 * (a field opened to be written in) comes when it is there – unless one types elsewhere by then.
 */

/** The field once fetched: a field opened then is there at once, not first its stand-in. */
let loaded: typeof Field | null = null;
const load = () =>
  import('./RichField').then((module) => {
    loaded = module.RichField;
    return module;
  });
whenIdle(() => void load());
const Lazy = lazy(() => load().then((module) => ({ default: module.RichField })));

/** One went on to another field or a menu since `before` had the focus: it stays there. */
function wentElsewhere(before: Element | null): boolean {
  const now = document.activeElement;
  return now !== before && (isTextTarget(now) || !!now?.closest('[role="menu"]'));
}

export function RichField({ ref, ...props }: ComponentProps<typeof Field>) {
  const inner = useRef<RichFieldHandle | null>(null);
  /** A focus asked for before the field was there, with what had it then. */
  const focusWhenThere = useRef<{ before: Element | null } | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (inner.current) inner.current.focus();
        else focusWhenThere.current = { before: document.activeElement };
      },
      replaceMention: (name) => inner.current?.replaceMention(name),
      insertMentionSign: () => inner.current?.insertMentionSign(),
      insert: (text) => inner.current?.insert(text),
      inList: () => inner.current?.inList() ?? false,
    }),
    [],
  );
  const attach = useCallback((handle: RichFieldHandle | null) => {
    inner.current = handle;
    const asked = focusWhenThere.current;
    if (!handle || !asked) return;
    focusWhenThere.current = null;
    if (!wentElsewhere(asked.before)) handle.focus();
  }, []);
  // Fetched already: the field itself at once – React's lazy would show the stand-in for a moment
  // even so (the user, 2026-12-21).
  // Decided once, as it mounts: going from one to the other would make the editor anew.
  const [Ready] = useState(() => loaded);
  if (Ready) return <Ready {...props} ref={attach} />;
  return (
    <Suspense
      fallback={
        <div
          className={cn(
            'relative break-words whitespace-pre-wrap',
            TEXTAREA_CONTROL,
            !props.value && 'text-muted-foreground',
            props.className,
          )}
        >
          <span className="relative">{props.value || props.placeholder}</span>
        </div>
      }
    >
      <Lazy {...props} ref={attach} />
    </Suspense>
  );
}
