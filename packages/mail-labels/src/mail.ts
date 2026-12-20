/**
 * A mail as the rules read it – built from whatever a mail library hands over (mailparser,
 * imapflow, postal-mime, a raw header list …). Every field is optional: a rule that needs one that
 * is missing simply does not match.
 */
export interface MailInput {
  /**
   * The mail's headers. Names in any case; a header given more than once as an array. A `Map`, a
   * plain object or a list of `[name, value]` pairs all work.
   */
  headers?:
    | Record<string, string | string[] | undefined>
    | Map<string, string | string[]>
    | Iterable<readonly [string, string]>;
  /** The sender: `"Anna <anna@acme.com>"`, a bare address, or `{ address, name }`. */
  from?: string | { address: string; name?: string };
  subject?: string;
  /** The plain-text body, if a rule should look at it (the default rules do not need it). */
  text?: string;
  attachments?: readonly { filename?: string; contentType?: string }[];
  /**
   * Someone the reader has written to before (their sent mail, contacts) – the strongest sign of a
   * person. Leave it out when you do not know.
   */
  known?: boolean;
}

/** The mail as rules see it: headers by lower-case name, the sender taken apart. */
export interface Mail {
  /** A header's first value, or `undefined`. */
  header(name: string): string | undefined;
  /** Whether the header is there at all. */
  has(name: string): boolean;
  /** Every header name, lower case. */
  headerNames: readonly string[];
  /** `anna@mail.acme.com`, lower case – `''` without one. */
  address: string;
  /** The part before the @: `anna`. */
  local: string;
  /** The part after the @: `mail.acme.com`. */
  domain: string;
  /** The display name, as given. */
  name: string;
  subject: string;
  text: string;
  attachments: readonly { filename: string; contentType: string }[];
  known: boolean | undefined;
}

const ADDRESS_IN = /<([^>]+)>/;

function parseFrom(from: MailInput['from']): { address: string; name: string } {
  if (!from) return { address: '', name: '' };
  if (typeof from !== 'string') return { address: from.address.trim(), name: from.name ?? '' };
  const bracket = ADDRESS_IN.exec(from);
  if (bracket?.[1])
    return {
      address: bracket[1].trim(),
      name: from.slice(0, bracket.index).trim().replace(/^"|"$/g, ''),
    };
  return { address: from.trim(), name: '' };
}

function headerMap(headers: MailInput['headers']): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (name: string, value: string | string[] | undefined) => {
    if (value === undefined) return;
    const key = name.toLowerCase();
    const values = Array.isArray(value) ? value : [value];
    map.set(key, [...(map.get(key) ?? []), ...values.map(String)]);
  };
  if (!headers) return map;
  if (headers instanceof Map) for (const [name, value] of headers) add(name, value);
  else if (Symbol.iterator in headers)
    for (const [name, value] of headers as Iterable<readonly [string, string]>) add(name, value);
  else for (const [name, value] of Object.entries(headers)) add(name, value);
  return map;
}

/** Reads a mail once for all rules. */
export function readMail(input: MailInput): Mail {
  const headers = headerMap(input.headers);
  const from = parseFrom(input.from ?? headers.get('from')?.[0]);
  const address = from.address.toLowerCase();
  const at = address.lastIndexOf('@');
  return {
    header: (name) => headers.get(name.toLowerCase())?.[0],
    has: (name) => headers.has(name.toLowerCase()),
    headerNames: [...headers.keys()],
    address,
    local: at < 0 ? address : address.slice(0, at),
    domain: at < 0 ? '' : address.slice(at + 1),
    name: from.name,
    subject: input.subject ?? headers.get('subject')?.[0] ?? '',
    text: input.text ?? '',
    attachments: (input.attachments ?? []).map((one) => ({
      filename: (one.filename ?? '').toLowerCase(),
      contentType: (one.contentType ?? '').toLowerCase(),
    })),
    known: input.known,
  };
}
