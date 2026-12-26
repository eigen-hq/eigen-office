import { useMediaQuery } from '@/hooks/use-media-query';
import { PHONE_QUERY } from '@/lib/path-end';
import { useViewChoice } from '@/lib/view-choice';
import { CLOUD_VIEWS, type CloudView } from '../lib/kinds';

/**
 * How files are drawn, remembered under `key` (`useViewChoice`) – on a phone as rows or tiles
 * alone, columns have no room there (the user, 2026-12-27): picked on a wider window, they show as
 * the list.
 */
export function useCloudView(key: string) {
  const phone = useMediaQuery(PHONE_QUERY);
  const [picked, setView] = useViewChoice(key, CLOUD_VIEWS, 'list');
  const view: CloudView = phone && picked === 'columns' ? 'list' : picked;
  return [view, setView] as const;
}
