import type { MePicture, PeoplePictures } from '@slider/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api-client';

/** One's own picture (Konto › Profil) and the pictures of the people one sees. */
const pictureKeys = {
  own: ['account', 'picture'] as const,
  people: ['people', 'pictures'] as const,
};

/** The links run out after hours (`/files/…`): asked again well before. */
const PEOPLE_REFRESH_MS = 60 * 60_000;

/** The own pictures of the people one sees, by id – for avatars (`PeoplePicturesSync`). */
export const usePeoplePictures = (enabled: boolean) =>
  useQuery({
    queryKey: pictureKeys.people,
    queryFn: () => apiRequest<PeoplePictures>('/people/pictures'),
    enabled,
    staleTime: PEOPLE_REFRESH_MS,
    refetchInterval: PEOPLE_REFRESH_MS,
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

/** Keeps an uploaded picture as one's own – every avatar shows it then. */
export function useSetPicture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (picture: Blob) =>
      apiRequest<MePicture>('/me/picture', { method: 'PUT', body: form(picture) }),
    onSuccess: (picture) => {
      queryClient.setQueryData(pictureKeys.own, picture);
      void queryClient.invalidateQueries({ queryKey: pictureKeys.people });
    },
  });
}

/** Back to the picture seeded by the name. */
export function useDeletePicture() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<void>('/me/picture', { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.setQueryData<MePicture>(pictureKeys.own, { url: null });
      void queryClient.invalidateQueries({ queryKey: pictureKeys.people });
    },
  });
}

