import type { WorkspaceUsageDetails } from '@slider/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api-client';
import { workspaceKeys } from './keys';

/** "Nutzung" of one workspace (any member): members, presentations and storage (BER-151). */
export const useWorkspaceUsage = (workspaceId: string | null) =>
  useQuery({
    queryKey: workspaceKeys.usage(workspaceId ?? ''),
    queryFn: () => api.get<WorkspaceUsageDetails>(`/workspaces/${workspaceId}/usage`),
    enabled: Boolean(workspaceId),
  });
