/**
 * What „Neu“ opens in the page, picked there: an agent (its order typed where one's agents are) or
 * a group (`gruppe`). One person is found by the side bar's search: a click there starts the
 * conversation.
 */
export type NewKind = 'agent' | 'gruppe';
const NEW_KINDS: readonly NewKind[] = ['agent', 'gruppe'];

/** `base`: the page the form opens over – Cloud's (`routes.cloud`, by the page one is on). */
export const newPath = (base: string, kind: NewKind, areaId?: string) =>
  `${base}?neu=${kind}${areaId ? `&bereich=${areaId}` : ''}`;

export const isNewKind = (value: string | null): value is NewKind =>
  NEW_KINDS.includes(value as NewKind);

/** Agents for whoever may have them work, groups always. */
export const newKinds = (agents: boolean): NewKind[] => [
  ...(agents ? (['agent'] as const) : []),
  'gruppe',
];
