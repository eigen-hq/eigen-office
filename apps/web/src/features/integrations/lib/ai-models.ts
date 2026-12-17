/**
 * The AI runs on three models of the same key: one for the agents and chats (`review`,
 * `runTurn`), a stronger one a call's agent may be set to think on (`create`, its id from when it
 * built presentations – `callModelConnection` is all that uses it now), a fast one for quick
 * requests and the mail's AI (`quick`, `runToolCall`). Other kinds have one model, just „Modell“.
 * The labels stand in sentences: „Modell für <label>“, „<label>: <model>“.
 */
export const AI_MODEL_ROLES = {
  review: {
    label: 'Agenten, Chats, Kommentare',
    hint: 'Die Agenten und Chats in Cloud und Sender, Antworten in Kommentaren und – wenn nicht anders gewählt – der Agent im Anruf, wenn er nachschaut.',
  },
  create: {
    label: 'Anrufe',
    hint: 'Für den Agenten im Anruf, wenn er unter „Der Agent im Anruf denkt mit“ darauf gestellt ist. Am besten das stärkste Modell.',
  },
  quick: {
    label: 'Schnelle Aufträge',
    hint: 'Einfache Aufträge sofort, „KI zur Mail“, Spam und „Neues“ in Sender und die Notizen nach einem Anruf. Am besten ein schnelles Modell.',
  },
} as const;

export type AiModelRole = keyof typeof AI_MODEL_ROLES;

/**
 * The choices for the model of calls (`create`): first the one it falls back to (`standard`
 * as shown, `fallback` its id – not offered twice), then what the service offers – and the
 * current one until the service answered.
 */
export function createModelOptions(
  offered: readonly { id: string; name: string }[],
  standard: string,
  fallback: string,
  current: string | null,
): { value: string; label: string }[] {
  const options = [
    { value: '', label: standard },
    ...offered
      .filter((model) => model.id !== fallback)
      .map((model) => ({ value: model.id, label: model.name })),
  ];
  if (current && !offered.some((model) => model.id === current)) {
    options.push({ value: current, label: current });
  }
  return options;
}
