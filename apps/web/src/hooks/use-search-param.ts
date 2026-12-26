import { useSearchParams } from 'react-router';

/**
 * One parameter of the address and what sets it, the others kept: `null` takes it out. A step for
 * the browser's back each time – not with `replace`.
 */
export function useSearchParam(name: string, options?: { replace?: boolean }) {
  const [params, setParams] = useSearchParams();
  const set = (value: string | null) =>
    setParams((now) => {
      const after = new URLSearchParams(now);
      if (value === null) after.delete(name);
      else after.set(name, value);
      return after;
    }, options);
  return [params.get(name), set] as const;
}
