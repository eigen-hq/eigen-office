import { useState, type ReactNode } from 'react';
import { cloudFileType, type CloudAgentFile, type CloudFileType } from '@slider/shared';
import { cn } from '@/lib/utils';
import { FolderIcon } from '@phosphor-icons/react';
import { usePictureRetry } from '../hooks/usePictureRetry';
import { FILE_KINDS } from '../lib/kinds';
import { KindFace } from './FileBrowser';
import { FileIcon } from './FileIcon';

/** A thing on an agent's desk, as far as its picture needs it. */
type DeskThing = Pick<CloudAgentFile, 'name' | 'kind' | 'thumbnailUrl'>;

/** What kind of file it is: a presentation by what the agent did, the rest by its name. */
const deskFileType = (file: Pick<DeskThing, 'name' | 'kind'>): CloudFileType =>
  file.kind === 'deck' || file.kind === 'deck-change' ? 'presentation' : cloudFileType(file.name);

/** Its symbol as the files show it – a folder's for a new folder. */
export function DeskIcon({ file }: { file: DeskThing }) {
  return file.kind === 'folder' ? (
    <FileIcon kind="folder" type={null} size={20} />
  ) : (
    <FileIcon kind="file" type={deskFileType(file)} size={20} />
  );
}

/** Its small picture, from the top; `children`: in its place while there is none. */
function SmallPicture({ file, children }: { file: DeskThing; children: ReactNode }) {
  if (!file.thumbnailUrl) return children;
  return <LoadedPicture url={file.thumbnailUrl}>{children}</LoadedPicture>;
}

function LoadedPicture({ url, children }: { url: string; children: ReactNode }) {
  const picture = usePictureRetry(url);
  // Failed once, its place is not left empty while it is asked for again: many have none at all.
  const [missed, setMissed] = useState('');
  const missing = picture.failed || missed === url;
  return (
    <>
      {missing && children}
      {!picture.failed && (
        <img
          src={picture.src}
          alt=""
          loading={missing ? 'eager' : 'lazy'}
          draggable={false}
          onLoad={() => setMissed('')}
          onError={() => {
            setMissed(url);
            picture.onError();
          }}
          className={missing ? 'sr-only' : 'size-full object-cover object-top'}
        />
      )}
    </>
  );
}

/**
 * A desk thing as a sheet, the way a folder's files peek out of it: its small picture, else its
 * kind's colour and symbol.
 */
export function DeskSheet({ file, className }: { file: DeskThing; className?: string }) {
  const look = FILE_KINDS[deskFileType(file)];
  const Glyph = file.kind === 'folder' ? FolderIcon : look.icon;
  return (
    <span
      className={cn(
        'block overflow-hidden rounded-md bg-muted shadow-md ring-1 ring-black/10',
        className,
      )}
    >
      <SmallPicture file={file}>
        <span className={cn('flex size-full items-start gap-1.5 p-2', look.tile, look.ink)}>
          <Glyph className="size-3.5 shrink-0" />
          <span className="mt-1 h-1 w-10 max-w-[50%] rounded-full bg-current opacity-40" />
        </span>
      </SmallPicture>
    </span>
  );
}

/** The picture of its tile, out to the edges as a file's: the top of its first page, else its kind. */
export function DeskPicture({ file }: { file: DeskThing }) {
  return (
    <SmallPicture file={file}>
      <KindFace name={file.name} type={deskFileType(file)} />
    </SmallPicture>
  );
}
