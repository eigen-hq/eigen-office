import type { WorkspaceColor } from '@slider/shared';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api } from '../api-client';
import { goneIsDone, heldList, unsentChange, useUnsent } from './unsent';

const listKey = (workspaceId: string) => ['workspaces', workspaceId, 'colors'] as const;
const pathOf = (workspaceId: string, color: string) =>
  `/workspaces/${workspaceId}/colors/${color.slice(1)}`;

/** The workspace's brand colours, in the order they were added. */
export const useWorkspaceColors = (workspaceId: string) =>
  useQuery({
    queryKey: listKey(workspaceId),
    queryFn: () => api.get<WorkspaceColor[]>(`/workspaces/${workspaceId}/colors`),
  });

interface InWorkspace {
  workspaceId: string;
}
const colorLine = ({ workspaceId }: InWorkspace) => `workspace-colors ${workspaceId}`;
const settleColors = (queryClient: QueryClient, { workspaceId }: InWorkspace) =>
  void queryClient.invalidateQueries({ queryKey: listKey(workspaceId) });
const patchColors = (
  queryClient: QueryClient,
  { workspaceId }: InWorkspace,
  change: (colors: WorkspaceColor[]) => WorkspaceColor[],
) => {
  const colors = heldList<WorkspaceColor>(queryClient, listKey(workspaceId));
  if (colors) queryClient.setQueryData(listKey(workspaceId), change(colors));
};

const colorPut = unsentChange<InWorkspace, { color: string; name: string }>({
  name: 'workspace-color',
  over: ['workspaces'],
  scope: colorLine,
  send: ({ args, input: { color, name } }) =>
    api.put<void>(pathOf(args.workspaceId, color), { name }),
  show: (queryClient, { args, input: { color, name } }) =>
    patchColors(queryClient, args, (colors) =>
      colors.some((each) => each.color === color)
        ? colors.map((each) => (each.color === color ? { ...each, name } : each))
        : [...colors, { color, name, canEdit: true }],
    ),
  settle: settleColors,
});

/** Adds a colour – or names one there already anew. */
export const usePutWorkspaceColor = (workspaceId: string) => useUnsent(colorPut, { workspaceId });

const colorDelete = unsentChange<InWorkspace, { color: string }>({
  name: 'workspace-color-delete',
  over: ['workspaces'],
  scope: colorLine,
  send: ({ args, input }) => goneIsDone(api.delete(pathOf(args.workspaceId, input.color))),
  show: (queryClient, { args, input }) =>
    patchColors(queryClient, args, (colors) => colors.filter((each) => each.color !== input.color)),
  settle: settleColors,
});

export const useDeleteWorkspaceColor = (workspaceId: string) =>
  useUnsent(colorDelete, { workspaceId });
