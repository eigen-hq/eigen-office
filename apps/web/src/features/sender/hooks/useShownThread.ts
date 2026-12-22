import { useSearchParams } from 'react-router';
import { CLOUD_THREAD_PARAM, SIDE_PANEL_PARAMS } from '@/lib/routes';

/** The thread open beside the page (`?thread=`), and what opens and closes it – one panel at a time. */
export function useShownThread() {
  const [params, setParams] = useSearchParams();
  const show = (rootId: string | null) =>
    setParams(
      (current) => {
        const after = new URLSearchParams(current);
        if (rootId) for (const each of SIDE_PANEL_PARAMS) after.delete(each);
        if (rootId) after.set(CLOUD_THREAD_PARAM, rootId);
        else after.delete(CLOUD_THREAD_PARAM);
        return after;
      },
      { replace: true },
    );
  return {
    id: params.get(CLOUD_THREAD_PARAM),
    open: (rootId: string) => show(rootId),
    close: () => show(null),
  };
}
