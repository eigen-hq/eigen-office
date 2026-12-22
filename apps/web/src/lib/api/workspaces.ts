import type {
  AgentAvatarStyle,
  MeResponse,
  Author,
  UpdateWorkspaceAiInput,
  Workspace,
  WorkspaceAi,
  WorkspaceMember,
  WorkspacePerson,
  WorkspaceRole,
} from '@slider/shared';
import { WORKSPACE_PRESENCE_POLL_MS } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiRequest } from '../api-client';
import { queryKeys, workspaceKeys } from './keys';

// ── Workspaces ──────────────────────────────────────────────────────────────

function useReloadMe() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.me });
}

export function useRenameWorkspace(workspaceId: string) {
  const reloadMe = useReloadMe();
  return useMutation({
    mutationFn: (name: string) => api.patch<Workspace>(`/workspaces/${workspaceId}`, { name }),
    onSuccess: () => reloadMe(),
  });
}

/** What the workspace's AI is called and whether an agent writes along in its calls. */
export const useWorkspaceAi = (workspaceId: string, shown = true) =>
  useQuery({
    queryKey: workspaceKeys.ai(workspaceId),
    queryFn: () => api.get<WorkspaceAi>(`/workspaces/${workspaceId}/ai`),
    enabled: shown,
  });

/** Admins only: names the AI, turns call notes on or off. */
export function useUpdateWorkspaceAi(workspaceId: string) {
  const queryClient = useQueryClient();
  const reloadMe = useReloadMe();
  return useMutation({
    mutationFn: (input: UpdateWorkspaceAiInput) =>
      api.patch<WorkspaceAi>(`/workspaces/${workspaceId}/ai`, input),
    onSuccess: (saved, input) => {
      queryClient.setQueryData(workspaceKeys.ai(workspaceId), saved);
      // The workspace carries the name too (the chat's field, the AI's messages).
      if (input.name !== undefined) void reloadMe();
    },
  });
}

/**
 * Admins only: how the workspace's agents look. Shown everywhere at once (the workspace in
 * `/me`); a refusal brings the server's choice back.
 */
export function useSetAgentAvatars(workspaceId: string) {
  const queryClient = useQueryClient();
  // Patched in place, not refetched: `/me` has observers without a fetch of their own (calls).
  const patch = (change: (workspace: Workspace) => Workspace) =>
    queryClient.setQueryData<MeResponse>(
      queryKeys.me,
      (me) =>
        me && {
          ...me,
          workspaces: me.workspaces?.map((workspace) =>
            workspace.id === workspaceId ? change(workspace) : workspace,
          ),
        },
    );
  const mutationKey = ['agent-avatars', workspaceId];
  return useMutation({
    mutationKey,
    // One pick after another, in the order made: the last one stays.
    scope: { id: `agent-avatars:${workspaceId}` },
    mutationFn: (style: AgentAvatarStyle) =>
      api.put<Workspace>(`/workspaces/${workspaceId}/agent-avatars`, { style }),
    onMutate: async (style) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.me });
      const before = queryClient
        .getQueryData<MeResponse>(queryKeys.me)
        ?.workspaces?.find((workspace) => workspace.id === workspaceId)?.agentAvatars;
      patch((workspace) => ({ ...workspace, agentAvatars: style }));
      return { before };
    },
    onSuccess: (saved) => {
      // A pick still to come is shown already – this answer would take it back.
      if (queryClient.isMutating({ mutationKey }) > 1) return;
      patch(() => saved);
    },
    onError: (_error, _style, context) => {
      const before = context?.before;
      if (before) patch((workspace) => ({ ...workspace, agentAvatars: before }));
    },
  });
}

/** Admins only. `null` removes the logo (back to the landscape drawn from its name). */
export function useWorkspaceLogo(workspaceId: string) {
  const reloadMe = useReloadMe();
  return useMutation({
    mutationFn: (file: File | null) => {
      if (!file)
        return apiRequest<Workspace>(`/workspaces/${workspaceId}/logo`, { method: 'DELETE' });
      const body = new FormData();
      body.append('file', file);
      return apiRequest<Workspace>(`/workspaces/${workspaceId}/logo`, { method: 'PUT', body });
    },
    onSuccess: () => reloadMe(),
  });
}

// ── Members ─────────────────────────────────────────────────────────────────

export const useMembers = (workspaceId: string, shown = true) =>
  useQuery({
    queryKey: workspaceKeys.members(workspaceId),
    queryFn: () => api.get<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`),
    enabled: shown,
  });

/** A person of the workspace for a direct chat's „Profil“: since when, areas, how to reach them. */
/** Everyone of the workspace as „Kontakte“ lists them (by name; guests see less). */
export const useWorkspacePeople = (workspaceId: string) =>
  useQuery({
    queryKey: workspaceKeys.people(workspaceId),
    queryFn: () => api.get<WorkspacePerson[]>(`/workspaces/${workspaceId}/people`),
  });

export const usePerson = (workspaceId: string, userId: string | null) =>
  useQuery({
    queryKey: workspaceKeys.person(workspaceId, userId ?? ''),
    queryFn: () => api.get<WorkspacePerson>(`/workspaces/${workspaceId}/people/${userId}`),
    enabled: !!userId,
  });

/**
 * The other members online right now. Polling is the heartbeat that keeps the viewer online for
 * the others too – only while the tab is visible (React Query pauses it in the background), so a
 * forgotten tab goes offline after a while. `null`: nobody to ask about (no workspace).
 */
export const useOnlineMembers = (workspaceId: string | null) =>
  useQuery({
    queryKey: workspaceKeys.online(workspaceId ?? ''),
    queryFn: () => api.post<Author[]>(`/workspaces/${workspaceId}/presence`),
    enabled: workspaceId !== null,
    refetchInterval: WORKSPACE_PRESENCE_POLL_MS,
    // A failed heartbeat is retried by the next one.
    retry: false,
  });

export function useUpdateMemberRole(workspaceId: string) {
  const queryClient = useQueryClient();
  const reloadMe = useReloadMe();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      api.patch<WorkspaceMember>(`/workspaces/${workspaceId}/members/${userId}`, { role }),
    onSuccess: () => {
      // The caller's own role may have changed.
      void reloadMe();
      // Pending till the list has the new role: what is shown meanwhile does not jump back.
      return queryClient.invalidateQueries({ queryKey: workspaceKeys.members(workspaceId) });
    },
  });
}
