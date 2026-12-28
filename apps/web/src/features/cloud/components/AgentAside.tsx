import { useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { readString, writeString } from '@/lib/storage';
import { BarHandle } from '@/shell/BarHandle';
import { t } from '@/lib/i18n';

/** The cards' width beside an agent's chat as one pulls it, kept in this browser. */
const KEY = 'slider.agent.asideWidth';
const MIN = 300;
/** What the chat keeps at least when the cards are pulled wide (its gap included). */
const CHAT_MIN = 380;

/** A width pulled with a handle, kept in this browser under `key`; `null`: the default. */
export function useKeptWidth(key: string) {
  const [width, setWidth] = useState<number | null>(() => {
    const kept = Number(readString(key));
    return kept > 0 ? kept : null;
  });
  const keep = (next: number | null) => {
    setWidth(next);
    writeString(key, next === null ? null : String(next));
  };
  return [width, keep] as const;
}

/**
 * The handle between an agent's chat and its cards (as Figma's panels): pulled, the cards take
 * that width; double-click back to `standard`. `beside`: chat and cards stand side by side –
 * stacked or the cards hidden, there is nothing to share and no handle.
 */
export function useAgentAside(
  beside: boolean,
  standard: number,
  /** The cards' column. */
  ref: RefObject<HTMLDivElement | null>,
): { style: CSSProperties | undefined; handle: ReactNode } {
  const [width, setWidth] = useKeptWidth(KEY);
  if (!beside) return { style: undefined, handle: null };
  return {
    style: { width: width ?? standard, maxWidth: `calc(100% - ${CHAT_MIN}px)` },
    handle: (
      <BarHandle
        label={t('Größe von Chat und Karten')}
        target={ref}
        min={MIN}
        max={() => Math.max(MIN, (ref.current?.parentElement?.clientWidth ?? 0) - CHAT_MIN)}
        onSize={setWidth}
        onReset={() => setWidth(null)}
      />
    ),
  };
}
