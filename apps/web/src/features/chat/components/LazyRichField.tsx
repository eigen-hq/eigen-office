import {
  lazy,
  Suspense,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { PageDots } from '@/components/page-dots';
import { cn } from '@/lib/utils';
import { whenIdle } from '@/lib/when-idle';
import { TEXTAREA_CONTROL } from '../lib/field';
import type { RichField as Field, RichFieldHandle } from './RichField';

/*
 * `RichField` loaded on its own: Lexical stays out of the app's first chunk (the AI's side panel
 * holds a message field everywhere). Fetched once the page stands (at once where a field shows), so
 * it is there by the time one types; until then its text stands where it will be, and a focus asked for meanwhile
 * (a field opened to be written in) comes when it is there.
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

export function RichField({ ref, ...props }: ComponentProps<typeof Field>) {
  const inner = useRef<RichFieldHandle | null>(null);
  const focusWhenThere = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (inner.current) inner.current.focus();
        else focusWhenThere.current = true;
      },
      replaceMention: (name) => inner.current?.replaceMention(name) ?? false,
      insertMentionSign: () => inner.current?.insertMentionSign(),
      insert: (text) => inner.current?.insert(text),
      replaceAll: (text) => inner.current?.replaceAll(text),
      inList: () => inner.current?.inList() ?? false,
    }),
    [],
  );
  const attach = useCallback((handle: RichFieldHandle | null) => {
    inner.current = handle;
    if (handle && focusWhenThere.current) {
      focusWhenThere.current = false;
      handle.focus();
    }
  }, []);
  // Fetched already: the field itself at once – React's lazy would show the stand-in for a moment
  // even so, its dots (`fill`) jumping in after a reply opening with them (the user, 2026-12-21).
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
          {/* A field filling its column: its dots already, as the field's (`RichField`). */}
          {props.fill && <PageDots field className="absolute inset-0" />}
          <span className="relative">{props.value || props.placeholder}</span>
        </div>
      }
    >
      <Lazy {...props} ref={attach} />
    </Suspense>
  );
}
