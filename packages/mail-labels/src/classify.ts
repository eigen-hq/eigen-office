import { readMail, type MailInput } from './mail';
import { from } from './match';
import { DEFAULT_LABELS, DEFAULT_RULES, type Rule } from './rules';

/** How a classifier decides – every field optional, the defaults as in {@link DEFAULT_RULES}. */
export interface ClassifierOptions {
  /**
   * The labels there are, in the order they win a tie. Default {@link DEFAULT_LABELS}; rules for a
   * label not listed here are ignored – so dropping `promotion` from the list switches it off.
   */
  labels?: readonly string[];
  /** The rules to start from, replacing the defaults. */
  rules?: readonly Rule[];
  /** Rules added to those – your own signs. */
  addRules?: readonly Rule[];
  /** A rule's weight by its `id`; `0` switches it off. */
  weights?: Readonly<Record<string, number>>;
  /**
   * Senders that always get a label – a domain (`acme.com`, also its subdomains) or a whole
   * address. A person's corrections go here: „this one is a newsletter“.
   */
  senders?: Readonly<Record<string, readonly string[]>>;
  /** The weight a sender in `senders` adds (default 3: it wins over any other sign). */
  senderWeight?: number;
  /** The least score a label needs (default 1). Below it the result's `label` is `null`. */
  threshold?: number;
  /** How far the winner must lead the runner-up (default 0). Closer: `null` – unsure. */
  margin?: number;
}

/** One rule that matched. */
export interface Match {
  rule: string;
  label: string;
  weight: number;
  reason: string;
}

export interface Classification {
  /** The label – `null` when no label reached the threshold or the lead was too small. */
  label: string | null;
  /** The winner's score (also when `label` is `null`: the best one's). */
  score: number;
  /** Every label's score. */
  scores: Record<string, number>;
  /** The rules that matched – the winning label's first, strongest first: why it got it. */
  matches: Match[];
}

export type Classifier = (mail: MailInput) => Classification;

/** A classifier with your labels, rules, weights and senders. */
export function createClassifier(options: ClassifierOptions = {}): Classifier {
  const labels = options.labels ?? DEFAULT_LABELS;
  const threshold = options.threshold ?? 1;
  const margin = options.margin ?? 0;
  const senderWeight = options.senderWeight ?? 3;
  const senderRules: Rule[] = Object.entries(options.senders ?? {})
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({
      id: `sender.${label}`,
      label,
      weight: senderWeight,
      reason: `its sender is set to ${label}`,
      test: from(...list),
    }));
  const rules = [...(options.rules ?? DEFAULT_RULES), ...(options.addRules ?? []), ...senderRules]
    .map((rule) => ({ ...rule, weight: options.weights?.[rule.id] ?? rule.weight }))
    .filter((rule) => rule.weight !== 0 && labels.includes(rule.label));
  const order = new Map(labels.map((label, index) => [label, index]));

  return (input) => {
    const mail = readMail(input);
    const scores: Record<string, number> = Object.fromEntries(labels.map((one) => [one, 0]));
    const matches: Match[] = [];
    for (const rule of rules) {
      if (!rule.test(mail)) continue;
      scores[rule.label] = (scores[rule.label] ?? 0) + rule.weight;
      matches.push({ rule: rule.id, label: rule.label, weight: rule.weight, reason: rule.reason });
    }
    for (const label of labels) scores[label] = Math.round((scores[label] ?? 0) * 100) / 100;
    const ranked = [...labels].sort(
      (a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || (order.get(a) ?? 0) - (order.get(b) ?? 0),
    );
    const [best, next] = ranked;
    const score = best ? (scores[best] ?? 0) : 0;
    const lead = score - (next ? (scores[next] ?? 0) : 0);
    // Why it got its label first: the winner's signs, strongest first, then the others.
    matches.sort(
      (a, b) => Number(b.label === best) - Number(a.label === best) || b.weight - a.weight,
    );
    return {
      label: best && score >= threshold && lead >= margin ? best : null,
      score,
      scores,
      matches,
    };
  };
}

/** Labels a mail with the default rules. */
export const classify: Classifier = createClassifier();
