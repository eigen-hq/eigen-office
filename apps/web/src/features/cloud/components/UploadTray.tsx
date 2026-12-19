import { useState } from 'react';
import { cloudFileType } from '@slider/shared';
import { formatFileSize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Icon } from '@/components/icon';
import { Progress } from '@/components/ui/progress';
import type { Uploads } from '../hooks/useUploads';
import { FileIcon } from './FileIcon';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InlineButton } from '@/components/ui/link';

/**
 * The uploads under way, bottom right: one line saying how far they are, the files below it –
 * each with its bar, a way to stop it and, when it failed, why and a retry. Stays until closed
 * once everything is through, so what failed is not missed. PDFs the server makes („Als PDF
 * ablegen“) stand here alike, without bytes to count or a way to stop them.
 */
export function UploadTray({
  uploads,
  onOpen,
}: {
  uploads: Uploads;
  onOpen: (nodeId: string) => void;
}) {
  const [folded, setFolded] = useState(false);
  const { items } = uploads;
  if (items.length === 0) return null;
  const done = items.filter((item) => item.status === 'done').length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const total = items.reduce((sum, item) => sum + item.size, 0);
  const sent = items.reduce((sum, item) => sum + Math.min(item.sent, item.size), 0);
  const pdfs = items.every((item) => item.made);
  const title = pdfs
    ? uploads.busy
      ? `${done} von ${items.length} PDFs abgelegt`
      : failed > 0
        ? `${failed} ${failed === 1 ? 'PDF' : 'PDFs'} nicht abgelegt`
        : items.length === 1
          ? '1 PDF abgelegt'
          : `${items.length} PDFs abgelegt`
    : uploads.busy
      ? `${done} von ${items.length} hochgeladen`
      : failed > 0
        ? `${failed} ${failed === 1 ? 'Upload' : 'Uploads'} fehlgeschlagen`
        : items.length === 1
          ? '1 Datei hochgeladen'
          : `${items.length} Dateien hochgeladen`;
  // What goes up can be stopped; what the server makes cannot.
  const stoppable = items.some(
    (item) => !item.made && (item.status === 'waiting' || item.status === 'sending'),
  );

  return (
    <Card
      size="sm"
      role="region"
      aria-label="Uploads"
      className="fixed right-6 bottom-6 z-50 w-[min(360px,calc(100vw-32px))]"
    >
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2" aria-live="polite">
          <Icon
            name={
              uploads.busy
                ? pdfs
                  ? 'pictureAsPdf'
                  : 'upload'
                : failed > 0
                  ? 'error'
                  : 'checkCircle'
            }
            size={18}
            className={cn(
              'shrink-0',
              uploads.busy
                ? 'text-muted-foreground'
                : failed > 0
                  ? 'text-destructive'
                  : 'text-green-600',
            )}
          />
          <span className="min-w-0 truncate">
            {title}
            {uploads.busy && total > 0 && (
              <span className="font-normal text-muted-foreground tabular-nums">
                {' '}
                | {Math.floor((sent / total) * 100)} %
              </span>
            )}
          </span>
        </CardTitle>
        <CardAction className="flex">
          <Button
            aria-label={folded ? 'Uploads zeigen' : 'Uploads einklappen'}
            size="icon-sm"
            onPress={() => setFolded(!folded)}
            variant="ghost"
            title={folded ? 'Uploads zeigen' : 'Uploads einklappen'}
          >
            <Icon name={folded ? 'expandLess' : 'expandMore'} />
          </Button>
          <Button
            aria-label={stoppable ? 'Alle Uploads abbrechen' : 'Schließen'}
            size="icon-sm"
            onPress={uploads.clear}
            variant="ghost"
            title={stoppable ? 'Alle Uploads abbrechen' : 'Schließen'}
          >
            <Icon name="close" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {uploads.busy && total > 0 && (
          <Progress aria-label="Uploads" value={(sent / total) * 100} />
        )}
        {!folded && (
          <ul className="flex max-h-[min(320px,40vh)] flex-col overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="group flex items-center gap-3 py-1.5">
                <FileIcon kind="file" type={cloudFileType(item.name)} size={32} />
                <div className="flex min-w-0 flex-1 flex-col">
                  {item.node ? (
                    <InlineButton
                      size="body"
                      onPress={() => item.node && onOpen(item.node.id)}
                      className="truncate text-left text-foreground"
                    >
                      {item.node.name}
                    </InlineButton>
                  ) : (
                    <span className="truncate text-sm text-foreground">{item.name}</span>
                  )}
                  <span
                    className={cn(
                      'truncate text-xs',
                      item.status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {item.status === 'failed'
                      ? item.error
                      : item.status === 'done'
                        ? item.created === false
                          ? `Neue Fassung | ${formatFileSize(item.size)}`
                          : formatFileSize(item.size)
                        : item.made
                          ? 'Wird erstellt'
                          : item.status === 'waiting'
                            ? 'Wartet'
                            : `${formatFileSize(item.sent)} von ${formatFileSize(item.size)}`}
                  </span>
                </div>
                {item.status === 'failed' && !item.made && (
                  <Button
                    aria-label={`${item.name} noch einmal hochladen`}
                    size="icon-sm"
                    onPress={() => uploads.retry(item.id)}
                    variant="ghost"
                    title={`${item.name} noch einmal hochladen`}
                  >
                    <Icon name="refresh" />
                  </Button>
                )}
                {item.status === 'done' ? (
                  <Icon name="check" size={16} className="mr-1.5 shrink-0 text-green-600" />
                ) : item.made ? null : (
                  <Button
                    aria-label={`Upload von ${item.name} abbrechen`}
                    size="icon-sm"
                    onPress={() => uploads.cancel(item.id)}
                    variant="ghost"
                    title={`Upload von ${item.name} abbrechen`}
                  >
                    <Icon name="close" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
