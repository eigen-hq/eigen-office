import { API_PREFIX, cloudPaths, type CloudNode } from '@slider/shared';

/** What a file's small picture goes by – a file of a list, or one peeking out of its folder. */
export type Pictured = Pick<CloudNode, 'id' | 'versionId' | 'thumbnail' | 'fileType'>;

/** Where it is. */
export const thumbnailUrl = ({ id, versionId }: Pictured) =>
  `${API_PREFIX}${cloudPaths.thumbnail(id, versionId)}`;

/** Pictures and PDFs draw theirs on first asking; everything else only once it is there. */
export const mayHaveThumbnail = ({ thumbnail, fileType }: Pictured) =>
  thumbnail || fileType === 'image' || fileType === 'pdf';
