/**
 * The environment's names are `OFFICE_…`; up to 0.1.3 they were `SLIDER_…`. A server whose
 * deploy/.env, compose file or service still says `SLIDER_URL`, `SLIDER_SECRET`,
 * `SLIDER_DATA_KEY` … keeps running unchanged: every `SLIDER_X` counts as `OFFICE_X` unless
 * `OFFICE_X` is set itself (then the new name wins, with a warning when the two differ).
 *
 * Runs first thing in the server and the supervisor – before anything reads the environment –
 * and writes into the object it gets (process.env), so direct reads further on see the new names.
 */
export function adoptOldEnvNames(
  env: NodeJS.ProcessEnv,
  warn: (message: string) => void = () => {},
): NodeJS.ProcessEnv {
  for (const [key, value] of Object.entries(env)) {
    if (!key.startsWith('SLIDER_') || value === undefined) continue;
    const name = `OFFICE_${key.slice('SLIDER_'.length)}`;
    const current = env[name];
    if (current === undefined || current === '') env[name] = value;
    else if (current !== value && value !== '') warn(`${key} and ${name} differ – ${name} wins.`);
  }
  return env;
}
