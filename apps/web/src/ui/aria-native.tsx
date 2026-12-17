import type { ButtonHTMLAttributes, PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import type { ButtonProps as RacButtonProps, PressEvent } from 'react-aria-components';

/*
 * React Aria's Button and Link (shadcn's `Button`/`LinkButton`) as a native element would be:
 * the kit's call sites pass `onClick`, `onPointerDown`, `onKeyDown`, `title`, `tabIndex`,
 * `draggable`, any `aria-*`, and their wrappers listen for what bubbles out of them (the tool
 * bars' focus-keeping `onMouseDown`, the tooltip, the popovers' press outside on the document).
 */

const goOn = (event: PressEvent) => event.continuePropagation();

/**
 * React Aria stops a press's pointerdown, click and Enter/Space where it starts; a native button
 * lets them bubble – so does ours (`onPressStart`/`Up`/`End` for the Button or Link).
 */
export const BUBBLE_PRESS = { onPressStart: goOn, onPressUp: goOn, onPressEnd: goOn } as const;

type Props = Record<string, unknown>;
type Handler = (event: { defaultPrevented: boolean }) => void;

const isHandler = (key: string) => /^on[A-Z]/.test(key);

/**
 * The `render` of a React Aria Button/Link: what React Aria leaves out (`title`, `tabIndex`,
 * `draggable`, `aria-busy`, `aria-keyshortcuts`, its drag events …) goes onto the element as it
 * is, attributes over React Aria's. Handlers run before React Aria's, so a caller's
 * `preventDefault` on Enter/Space keeps the press from starting (a menu button opening on the
 * key, as a native button does); `onKeyDown` stays the raw event – React Aria's own would stop
 * every key from bubbling. Its `onMouseDown` only stops the event (nothing else without
 * `preventFocusOnPress`), so only the caller's is kept: the tool bars around a button keep the
 * focus in the text with theirs. `as` renders another element (react-router's `Link`).
 */
export function renderNative(native: object, as?: (props: Props) => ReactElement) {
  return (aria: object): ReactElement => {
    const own = native as Props;
    const theirProps = aria as Props;
    const out: Props = { ...theirProps, onMouseDown: own.onMouseDown };
    for (const [key, value] of Object.entries(own)) {
      if (value === undefined || key === 'onMouseDown') continue;
      const theirs = theirProps[key];
      if (isHandler(key) && typeof value === 'function' && typeof theirs === 'function') {
        out[key] =
          key === 'onKeyDown'
            ? (event: { defaultPrevented: boolean }) => {
                (value as Handler)(event);
                if (!event.defaultPrevented) (theirs as Handler)(event);
              }
            : key === 'onPointerDown'
              ? (event: ReactPointerEvent<HTMLElement>) => {
                  (value as Handler)(event);
                  // React Aria lets go of the pointer a press starts with; a drag handle that took
                  // it (`setPointerCapture`) keeps it.
                  const element = event.currentTarget;
                  const kept = element.hasPointerCapture(event.pointerId);
                  (theirs as Handler)(event);
                  if (kept && !element.hasPointerCapture(event.pointerId))
                    element.setPointerCapture(event.pointerId);
                }
              : (event: { defaultPrevented: boolean }) => {
                  (value as Handler)(event);
                  (theirs as Handler)(event);
                };
      } else out[key] = value;
    }
    if (as) return as(out);
    // `type` comes from React Aria (`button` by default).
    return <button {...out} />;
  };
}

/**
 * A native button's props as React Aria's Button takes them: `disabled` → `isDisabled`;
 * `onClick` to React Aria (a pointer's real click; Enter/Space a click of their own on key up,
 * `detail` 0); the form's props; the rest onto the element (`renderNative`).
 */
export function ariaButtonProps({
  disabled,
  onClick,
  type = 'button',
  form,
  formAction,
  formEncType,
  formMethod,
  formNoValidate,
  formTarget,
  name,
  value,
  autoFocus,
  ...native
}: ButtonHTMLAttributes<HTMLButtonElement>): Omit<RacButtonProps, 'children' | 'className'> {
  return {
    ...BUBBLE_PRESS,
    isDisabled: disabled ?? false,
    onClick: onClick as RacButtonProps['onClick'],
    type: type === 'submit' || type === 'reset' ? type : 'button',
    form,
    formAction: formAction as RacButtonProps['formAction'],
    formEncType,
    formMethod,
    formNoValidate,
    formTarget,
    name,
    value: value === undefined ? undefined : String(value),
    autoFocus,
    render: renderNative(native),
  };
}
