import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { API_PREFIX, cloudPaths, cloudPreviewKind, type CloudPublic } from '@slider/shared';
import { useCloudPublic } from '@/lib/api';
import { ApiError } from '@/lib/api-client';
import { formatDay, formatFileSize, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { pageRowClass, rowMarkClass } from '@/lib/page-row';
import { AppLogo } from './components/AppSwitcher';
import { FileIcon } from './components/FileIcon';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { InlineButton } from '@/components/ui/link';
import { Skeleton } from '@/components/ui/skeleton';
import { CaretRightIcon, DownloadSimpleIcon, LinkBreakIcon } from '@phosphor-icons/react';

type PublicNode = CloudPublic['node'];
const FOLDER_PARAM = 'ordner';

const save = (path: string) => {
  const link = document.createElement('a');
  link.href = `${API_PREFIX}${path}`;
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
};

/** A shared file by itself: what it looks like where the browser can show it, and a way to load it. */
function SharedFile({ token, node }: { token: string; node: PublicNode }) {
  const kind = cloudPreviewKind(node.name, node.sizeBytes);
  const url = `${API_PREFIX}${cloudPaths.publicContent(token, node.id)}`;
  return (
    <div className="flex flex-col items-center gap-6">
      {kind === 'image' ? (
        <img
          src={url}
          alt={node.name}
          className="max-h-[60vh] max-w-full rounded-sm object-contain shadow-lg"
        />
      ) : kind === 'video' ? (
        <video src={url} controls playsInline className="max-h-[60vh] max-w-full rounded-xl" />
      ) : kind === 'audio' ? (
        <audio src={url} controls className="w-full max-w-md" />
      ) : (
        <FileIcon kind="file" type={node.fileType} size={56} />
      )}
      <div className="flex flex-col items-center gap-1 text-center">
        <h1 className="text-2xl font-semibold text-foreground">{node.name}</h1>
        <p className="text-sm text-muted-foreground">
          {formatFileSize(node.sizeBytes)} | geändert {formatRelativeTime(node.updatedAt)}
        </p>
      </div>
      <Button size="lg" onPress={() => save(cloudPaths.publicContent(token, node.id, true))}>
        <DownloadSimpleIcon data-icon="inline-start" />
        Herunterladen
      </Button>
    </div>
  );
}

function Row({
  token,
  node,
  onOpen,
}: {
  token: string;
  node: PublicNode;
  onOpen: (node: PublicNode) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <li
      className={cn(
        pageRowClass,
        'flex gap-3 has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-ring/50',
      )}
    >
      <span className={rowMarkClass}>
        {node.thumbnail && node.fileType === 'image' && !failed ? (
          <img
            src={`${API_PREFIX}${cloudPaths.publicThumbnail(token, node.id)}`}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className="size-5 shrink-0 rounded-sm object-cover"
          />
        ) : (
          <FileIcon kind={node.kind} type={node.fileType} size={20} />
        )}
      </span>
      <InlineButton
        onPress={() => onOpen(node)}
        className="block min-w-0 flex-1 truncate text-left text-foreground outline-none after:absolute after:inset-0"
      >
        {node.name}
      </InlineButton>
      <span className="text-sm text-muted-foreground max-sm:hidden">
        {formatRelativeTime(node.updatedAt)}
      </span>
      <span className="w-20 text-right text-sm text-muted-foreground tabular-nums">
        {formatFileSize(node.sizeBytes)}
      </span>
      {node.kind === 'folder' ? (
        <CaretRightIcon className="size-4 shrink-0 text-muted-foreground" />
      ) : (
        <DownloadSimpleIcon className="size-4 shrink-0 text-muted-foreground" />
      )}
    </li>
  );
}

/**
 * `/s/:token` – what a link shows to someone without an account: the shared file, or the shared
 * folder to walk through, each file to load and the folder as one ZIP. Nothing else of the
 * workspace, and nothing once the link expired or was taken back.
 */
export function Component() {
  const { token = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const folderId = params.get(FOLDER_PARAM);
  const shared = useCloudPublic(token, folderId);
  const data = shared.data;
  const openFolder = (id: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set(FOLDER_PARAM, id);
      else next.delete(FOLDER_PARAM);
      return next;
    });

  return (
    <div className="flex min-h-full flex-col pt-[env(safe-area-inset-top)]">
      <title>{data ? `${data.root.name} | Workspace` : 'Workspace'}</title>
      <header className="flex h-15 shrink-0 items-center justify-between px-4">
        <AppLogo app="cloud" />
        {data && (
          <p className="text-sm text-muted-foreground max-sm:hidden">
            Geteilt von {data.sharedBy} | {data.workspaceName}
            {data.expiresAt && ` | gültig bis ${formatDay(data.expiresAt)}`}
          </p>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-220 flex-1 flex-col px-4 pt-6 pb-16">
        {shared.isPending ? (
          <Skeleton aria-hidden className="h-64" />
        ) : shared.isError || !data ? (
          <div className="m-auto flex max-w-sm flex-col items-center gap-3 text-center">
            <LinkBreakIcon className="text-muted-foreground" />
            <h1 className="text-2xl font-semibold text-foreground">
              Dieser Link führt nirgends hin
            </h1>
            {/* The title says it is gone, the text what to do; another refusal says itself. */}
            <p className="text-sm text-muted-foreground">
              {shared.error instanceof ApiError && shared.error.code !== 'link_revoked'
                ? shared.error.message
                : 'Er ist abgelaufen oder wurde entfernt. Frag die Person, die ihn geteilt hat, nach einem neuen.'}
            </p>
          </div>
        ) : data.node.kind === 'file' ? (
          <Card className="m-auto w-full">
            <CardContent>
              <SharedFile token={token} node={data.node} />
            </CardContent>
          </Card>
        ) : (
          <div className={cn('flex flex-col gap-5', shared.isPlaceholderData && 'opacity-60')}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                {data.path.length > 0 && (
                  <nav aria-label="Pfad" className="flex items-center gap-1 text-sm">
                    {data.path.map((each) => (
                      <span key={each.id} className="flex items-center gap-1">
                        <InlineButton
                          onPress={() => openFolder(each.id === data.root.id ? null : each.id)}
                        >
                          {each.name}
                        </InlineButton>
                        <CaretRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      </span>
                    ))}
                  </nav>
                )}
                <h1 className="flex min-w-0 items-center gap-3 text-2xl font-semibold tracking-tight text-foreground">
                  <FileIcon kind="folder" type={null} />
                  <span className="truncate">{data.node.name}</span>
                </h1>
              </div>
              {data.children.length > 0 && (
                <Button
                  variant="outline"
                  onPress={() => save(cloudPaths.publicArchive(token, data.node.id))}
                  size="lg"
                >
                  <DownloadSimpleIcon data-icon="inline-start" />
                  Alles herunterladen
                </Button>
              )}
            </div>
            {data.children.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Hier liegt noch nichts.
              </p>
            ) : (
              <ul className="flex flex-col">
                {data.children.map((child) => (
                  <Row
                    key={child.id}
                    token={token}
                    node={child}
                    onOpen={(node) =>
                      node.kind === 'folder'
                        ? openFolder(node.id)
                        : save(cloudPaths.publicContent(token, node.id, true))
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
