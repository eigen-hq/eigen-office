/**
 * Several things deleted at once (picked together): every request sent, all waited for – the
 * caller's lists are asked again once, when every one is through, so none comes back for a
 * moment. Refused ones make the error: the first refusal's words, and how many went anyway.
 */
export async function deleteEach(
  ids: readonly string[],
  remove: (id: string) => Promise<unknown>,
): Promise<void> {
  const results = await Promise.allSettled(ids.map((id) => remove(id)));
  const refused = results.filter((result) => result.status === 'rejected');
  const [first] = refused;
  if (!first) return;
  const reason = first.reason instanceof Error ? first.reason.message : String(first.reason);
  const done = ids.length - refused.length;
  throw new Error(done > 0 ? `${done} von ${ids.length} gelöscht. ${reason}` : reason);
}
