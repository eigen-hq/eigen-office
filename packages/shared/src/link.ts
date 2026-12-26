const parseUrl = (input: string): URL | null => {
  try {
    return new URL(input.trim());
  } catch {
    return null;
  }
};

/**
 * The link without a user name or password in it, for showing it: a stored one may carry them.
 */
export function withoutCredentials(input: string): string {
  const url = parseUrl(input);
  if (!url || (url.username === '' && url.password === '')) return input;
  url.username = '';
  url.password = '';
  return url.toString();
}
