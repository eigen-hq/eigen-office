import { useState } from 'react';
import { Link } from 'react-router';
import {
  CLOUD_FOLDER_TYPE,
  isCloudReference,
  isPictureAttachment,
  searchFold,
  type CloudAgentDetail,
  type SenderFile,
} from '@slider/shared';
import { attachmentUrl, useChatFiles, usePlaceChatFile } from '@/lib/api';
import { formatDateTime, formatFileSize, formatRelativeTime } from '@/lib/format';
import { APP_NAMES } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { referenceRoute } from '@/features/attachments';
import { DestinationDialog, type Destination } from '@/features/cloud';
import { Button } from '@/components/ui/button';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { type ShowToast } from '@/lib/toast';
import { ActionMenu, type MenuAction } from '@/components/action-menu';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import {
  ArrowSquareOutIcon,
  DownloadSimpleIcon,
  FilesIcon,
  FolderIcon,
  FolderUserIcon,
  PaperclipIcon,
} from '@phosphor-icons/react';

/** A file in the list: a conversation's, or one put on an agent's chat (no time, not in Cloud). */
type ChatFile = Omit<SenderFile, 'createdAt'> & { createdAt: string | null };

/**
 * An agent's „Dateien“: what was put on the messages of its chats that came with it – its first
 * and the open order's –, newest first.
 */
export function agentFiles(agent: CloudAgentDetail): ChatFile[] {
  return agent.chats
    .flatMap((chat) => chat.messages)
    .flatMap((message) =>
      (message.attachments ?? []).map((attachment) => ({
        attachment,
        author: message.author,
        messageId: message.id,
        createdAt: null,
        node: null,
        filing: null,
      })),
    )
    .reverse();
}

/**
 * A chat's „Dateien“: every file sent in it, newest first – who sent it, when, where it lies in
 * Cloud. A conversation's (`channelId`): where the AI would put one away stands beside it with one
 * click – in Cloud already (an area's chat puts its files into „Chat-Dateien“) it moves there,
 * else a copy is filed there („Ablegen“); „…“ picks another place. An agent's chat (`files`, from
 * its messages): the files to open and load.
 */
export function ChatFiles({
  channelId,
  files: given,
  workspaceId,
  search,
  notify,
}: {
  channelId?: string;
  files?: ChatFile[];
  workspaceId: string;
  /** The page's search: the files by their names. */
  search: string;
  notify: ShowToast;
}) {
  const query = useChatFiles(channelId ?? '', !!channelId);
  const place = usePlaceChatFile(workspaceId);
  const [picking, setPicking] = useState<ChatFile | null>(null);
  const wanted = searchFold(search.trim());
  const all: ChatFile[] = given ?? query.data ?? [];
  const files = all.filter((one) => !wanted || searchFold(one.attachment.name).includes(wanted));

  const put = (one: ChatFile, to?: Destination) => {
    place.mutate(
      {
        attachmentId: one.attachment.id,
        ...(to && { place: { areaId: to.areaId ?? null, parentId: to.parentId ?? null } }),
      },
      {
        // Filed or moved, the row shows its new place.
        onSuccess: () => setPicking(null),
        onError: (error) => notify(error.message, 'danger'),
      },
    );
  };

  // Read in a moment: nothing turns meanwhile.
  if (!given && query.isPending) return <div className="flex-1" />;
  if (!given && query.isError) {
    return <p className="m-auto text-sm text-muted-foreground">{query.error.message}</p>;
  }
  if (files.length === 0) {
    return (
      <div className="m-auto">
        <Empty>
          <EmptyHeader>
            <EmptyTitle role="heading" aria-level={2}>
              {wanted ? 'Nichts gefunden' : 'Noch keine Dateien'}
            </EmptyTitle>
            <EmptyDescription>
              {wanted
                ? `Keine Datei heißt wie „${search.trim()}“.`
                : 'Was hier geschickt wird – eingefügt oder mit der Büroklammer –, steht hier.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  return (
    <>
      <ul aria-label="Dateien" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {files.map((one) => {
          // A Cloud file or folder a message points to: opens there, nothing of its own to load.
          const pointed = isCloudReference(one.attachment);
          const open = pointed
            ? referenceRoute(workspaceId, one.attachment)
            : attachmentUrl(one.attachment.id);
          const picture = !pointed && isPictureAttachment(one.attachment.type);
          const Glyph = !pointed
            ? PaperclipIcon
            : one.attachment.type === CLOUD_FOLDER_TYPE
              ? FolderIcon
              : FilesIcon;
          const actions: MenuAction[] = pointed
            ? [
                {
                  label: `In ${APP_NAMES.cloud} öffnen`,
                  icon: <ArrowSquareOutIcon />,
                  onSelect: () => window.open(routes.inCloud(open)),
                },
              ]
            : [
                ...(one.node
                  ? [
                      {
                        label: `In ${APP_NAMES.cloud} öffnen`,
                        icon: <ArrowSquareOutIcon />,
                        onSelect: () =>
                          window.open(routes.inCloud(routes.cloudFile(workspaceId, one.node!.id))),
                      } satisfies MenuAction,
                    ]
                  : []),
                ...(channelId
                  ? [
                      {
                        label: one.node ? 'Verschieben …' : `In ${APP_NAMES.cloud} ablegen …`,
                        icon: <FolderUserIcon />,
                        onSelect: () => setPicking(one),
                      } satisfies MenuAction,
                    ]
                  : []),
                {
                  label: 'Laden',
                  icon: <DownloadSimpleIcon />,
                  onSelect: () => window.open(attachmentUrl(one.attachment.id, true)),
                },
              ];
          return (
            <li key={one.attachment.id} className="group">
              {/* shadcn's item: its picture as the item's image, name and what it is beside it. */}
              <Item size="sm">
                <ItemMedia variant="image">
                  <a
                    href={open}
                    target={pointed ? undefined : '_blank'}
                    rel="noreferrer"
                    tabIndex={-1}
                    aria-hidden
                    className="flex size-full items-center justify-center bg-muted"
                  >
                    {picture ? (
                      <img
                        src={attachmentUrl(one.attachment.id)}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <Glyph className="size-4 shrink-0 text-muted-foreground" />
                    )}
                  </a>
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="max-w-full">
                    <a
                      href={open}
                      target={pointed ? undefined : '_blank'}
                      rel="noreferrer"
                      className="truncate rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      {one.attachment.name}
                    </a>
                  </ItemTitle>
                  <ItemDescription className="flex min-w-0 items-center gap-1">
                    {one.createdAt && (
                      <>
                        <time title={formatDateTime(one.createdAt)} className="shrink-0">
                          {formatRelativeTime(one.createdAt)}
                        </time>
                        <span aria-hidden>|</span>
                      </>
                    )}
                    {one.author && (
                      <>
                        <span className="shrink-0">{one.author.name}</span>
                        <span aria-hidden>|</span>
                      </>
                    )}
                    <span className="shrink-0">
                      {one.attachment.type === CLOUD_FOLDER_TYPE
                        ? 'Ordner'
                        : formatFileSize(one.attachment.size)}
                    </span>
                    {one.node && (
                      <>
                        <span aria-hidden>|</span>
                        <Link
                          to={routes.cloudFile(workspaceId, one.node.id)}
                          title={`In ${APP_NAMES.cloud}: ${one.node.place}`}
                          className="truncate"
                        >
                          {one.node.place}
                        </Link>
                      </>
                    )}
                  </ItemDescription>
                </ItemContent>
                {one.filing && (
                  // On a phone in a line of its own under the file (the item wraps).
                  <span className="flex min-w-0 shrink items-center gap-2 max-sm:order-last max-sm:basis-full">
                    <span
                      className="truncate text-xs text-muted-foreground"
                      title={[`nach ${one.filing.place}`, one.filing.why]
                        .filter(Boolean)
                        .join(' | ')}
                    >
                      nach {one.filing.place}
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      isDisabled={place.isPending}
                      onPress={() => put(one)}
                    >
                      {one.node ? 'Verschieben' : 'Ablegen'}
                    </Button>
                  </span>
                )}
                <ActionMenu
                  label={`Aktionen für ${one.attachment.name}`}
                  triggerSize="icon-sm"
                  actions={actions}
                />
              </Item>
            </li>
          );
        })}
      </ul>
      {picking && (
        <DestinationDialog
          workspaceId={workspaceId}
          nodes={[]}
          heading={picking.attachment.name}
          verb={picking.node ? 'verschieben' : 'ablegen'}
          pending={place.isPending}
          error={place.error?.message ?? null}
          onPick={(to) => put(picking, to)}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}
