import type { MePicture, PeoplePictures } from '@slider/shared';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api-client';
import { heldFileUrl } from '../kept-files';
import { keepUnsentFile, unsentChange, unsentFile, useUnsent } from './unsent';

/** One's own picture (Konto › Profil) and the pictures of the people and agents one sees. */
const pictureKeys = {
  own: ['account', 'picture'] as const,
  people: ['people', 'pictures'] as const,
};

/** The links run out after hours (`/files/…`): asked again well before. */
export const PICTURES_REFRESH_MS = 60 * 60_000;

/** The own pictures of the people and agents one sees, by id – for avatars (`PeoplePicturesSync`). */
export const usePeoplePictures = (enabled: boolean) =>
  useQuery({
    queryKey: pictureKeys.people,
    queryFn: () => apiRequest<PeoplePictures>('/people/pictures'),
    enabled,
    staleTime: PICTURES_REFRESH_MS,
    refetchInterval: PICTURES_REFRESH_MS,
  });

/** One's own picture. */
export const useMePicture = (shown = true) =>
  useQuery({
    queryKey: pictureKeys.own,
    queryFn: () => apiRequest<MePicture>('/me/picture'),
    enabled: shown,
    staleTime: 60_000,
  });

const form = (picture: Blob) => {
  const body = new FormData();
  body.append('file', picture, 'bild.jpg');
  return body;
};

/**
 * Whose picture (`id`: one's own account's, or an agent's) and which: a file kept till it is sent –
 * none: back to the one drawn.
 */
type PictureSet = { id: string; agent: boolean; fileId?: string };
const pictureChange = unsentChange<null, PictureSet, string | null>({
  name: 'picture',
  over: ['account', 'people'],
  scope: () => 'pictures',
  fileOf: ({ fileId }) => fileId,
  send: async ({ input: { id, agent, fileId } }) => {
    const path = agent ? `/cloud/agents/${id}/picture` : '/me/picture';
    if (!fileId) {
      await apiRequest<void>(path, { method: 'DELETE' });
      return null;
    }
    const body = form(await unsentFile(fileId));
    return (await apiRequest<MePicture>(path, { method: 'PUT', body })).url;
  },
  show: (queryClient, { input }) => {
    const url = input.fileId ? heldFileUrl(input.fileId) : null;
    if (url || !input.fileId) placePicture(queryClient, input, url);
  },
  placed: (queryClient, { input }, url) => placePicture(queryClient, input, url),
  settle: (queryClient) => {
    void queryClient.invalidateQueries({ queryKey: pictureKeys.own });
    void queryClient.invalidateQueries({ queryKey: pictureKeys.people });
  },
});

/** Every avatar shows it. */
function placePicture(
  queryClient: QueryClient,
  { id, agent }: PictureSet,
  url: string | null,
): void {
  if (!agent) queryClient.setQueryData<MePicture>(pictureKeys.own, { url });
  queryClient.setQueryData<PeoplePictures>(pictureKeys.people, (before) => {
    if (!before || (before[id] ?? null) === url) return before;
    const { [id]: _old, ...others } = before;
    return url ? { ...others, [id]: url } : others;
  });
}

function usePictureChange() {
  const { mutate } = useUnsent(pictureChange, null);
  return async (whose: Omit<PictureSet, 'fileId'>, picture: Blob | null) => {
    if (!picture) return mutate(whose);
    const fileId = crypto.randomUUID();
    await keepUnsentFile(fileId, new File([picture], 'bild.jpg', { type: picture.type }));
    mutate({ ...whose, fileId });
  };
}

/**
 * One's own picture – `null`: back to the one seeded by the name; every avatar follows at once.
 * Throws, in words, where it cannot wait to be sent.
 */
export function useSetPicture(userId: string) {
  const change = usePictureChange();
  return (picture: Blob | null) => change({ id: userId, agent: false }, picture);
}

/** An agent's own picture – `null`: back to the one drawn by its id; as {@link useSetPicture}. */
export function useAgentPictureChange() {
  const change = usePictureChange();
  return (agentId: string, picture: Blob | null) => change({ id: agentId, agent: true }, picture);
}
