import { t } from '@/lib/i18n';

/**
 * Several things deleted at once (picked together): every request sent, all waited for – the
 * caller's lists are asked again once, when every one is through, so none comes back for a
 * moment. Refused ones make the error: the first refusal as it came – with how many went anyway,
 * when some did. `said`: what went is called – „entfernt“ where a link goes and the thing stays.
 */
export async function deleteEach<T = string>(
  ids: readonly T[],
  remove: (id: T) => Promise<unknown>,
  said = t('gelöscht'),
): Promise<void> {
  const results = await Promise.allSettled(ids.map((id) => remove(id)));
  const refused = results.filter((result) => result.status === 'rejected');
  const [first] = refused;
  if (!first) return;
  const done = ids.length - refused.length;
  if (done === 0) throw first.reason;
  const reason = first.reason instanceof Error ? first.reason.message : String(first.reason);
  throw new Error(
    t('{{done}} von {{ids}} {{said}}. {{reason}}', { done, ids: ids.length, said, reason }),
  );
}
