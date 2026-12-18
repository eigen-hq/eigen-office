import { toBase64Url } from './token-crypto';

/** One authorization-code flow's secrets: PKCE verifier and challenge, state and nonce. */
export interface Pkce {
  state: string;
  verifier: string;
  challenge: string;
  /** Echoed in the ID token; binds it to this browser's login attempt. */
  nonce: string;
}

const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

export async function createPkce(): Promise<Pkce> {
  const verifier = randomToken();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return {
    state: randomToken(),
    verifier,
    challenge: toBase64Url(new Uint8Array(digest)),
    nonce: randomToken(),
  };
}
