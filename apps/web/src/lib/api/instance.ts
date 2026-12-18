import type { InstanceWorkspaceList } from '@slider/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api-client';

/** The instance admin's dashboard `/instanz` (BER-167). */

const INSTANCE_KEY = ['instance'] as const;
const instanceKeys = {
  overview: [...INSTANCE_KEY, 'overview'] as const,
  timeline: (query: string) => [...INSTANCE_KEY, 'timeline', query] as const,
  aiUsage: (query: string) => [...INSTANCE_KEY, 'ai-usage', query] as const,
  history: [...INSTANCE_KEY, 'history'] as const,
  users: (q: string, offset: number) => [...INSTANCE_KEY, 'users', q, offset] as const,
  workspaces: (q: string, offset: number) => [...INSTANCE_KEY, 'workspaces', q, offset] as const,
};

const listQuery = (q: string, offset: number) => {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (offset > 0) params.set('offset', String(offset));
  const search = params.toString();
  return search ? `?${search}` : '';
};

export const useInstanceWorkspaces = (q: string, offset: number) =>
  useQuery({
    queryKey: instanceKeys.workspaces(q, offset),
    queryFn: () => api.get<InstanceWorkspaceList>(`/instance/workspaces${listQuery(q, offset)}`),
    placeholderData: keepPreviousData,
  });
