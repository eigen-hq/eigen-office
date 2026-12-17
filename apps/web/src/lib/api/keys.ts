/** Central query keys, so invalidation stays consistent across features. */
export const queryKeys = {
  me: ['me'] as const,
};

/**
 * Login, workspaces, members and invitations (BER-129). The list of the account's workspaces
 * and pending invitations comes with `GET /me`, so mutations that change them reload `me`.
 */
export const workspaceKeys = {
  providers: ['auth', 'providers'] as const,
  members: (workspaceId: string) => ['workspaces', workspaceId, 'members'] as const,
  /** One person as a direct chat's „Profil“ shows them. */
  people: (workspaceId: string) => ['workspaces', workspaceId, 'people'] as const,
  person: (workspaceId: string, userId: string) =>
    ['workspaces', workspaceId, 'people', userId] as const,
  invites: (workspaceId: string) => ['workspaces', workspaceId, 'invites'] as const,
  /** What happens to someone's reviews if they left now (BER-165). */
  departure: (workspaceId: string, userId: string, successor: string | null) =>
    ['workspaces', workspaceId, 'departure', userId, successor] as const,
  /** Members, presentations and storage of one workspace – the "Nutzung" page (BER-151). */
  usage: (workspaceId: string) => ['workspaces', workspaceId, 'usage'] as const,
  /** The other members online right now (the header's avatars). */
  online: (workspaceId: string) => ['workspaces', workspaceId, 'online'] as const,
  /** Company login of one workspace (BER-162), admins only. */
  sso: (workspaceId: string) => ['workspaces', workspaceId, 'sso'] as const,
  /**
   * A workspace's integrations – or the instance's (`null`) – admins only. All under one root:
   * the instance's change what every workspace sees.
   */
  integrations: (workspaceId: string | null) =>
    ['integrations', workspaceId ?? 'instance'] as const,
  join: (token: string) => ['join', token] as const,
  passkeys: ['account', 'passkeys'] as const,
  /** „KI-Apps“: AI apps let into the account over MCP. */
  appConnections: ['account', 'app-connections'] as const,
  identities: ['account', 'identities'] as const,
  /** The other accounts signed in on this browser (`GET /auth/accounts`). */
  otherAccounts: ['account', 'others'] as const,
};
