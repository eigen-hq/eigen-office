import { useState } from 'react';
import { cloudFileType } from '@slider/shared';
import { formatFileSize, pluralize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';
import type { Uploads } from '../hooks/useUploads';
import { FileIcon } from './FileIcon';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InlineButton } from '@/components/ui/link';
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CaretUpIcon,
  CheckIcon,
  XIcon,
} from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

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
      ? t('{{done}} von {{items}} PDFs abgelegt', { done, items: items.length })
      : failed > 0
        ? t('{{amount}} nicht abgelegt', { amount: pluralize(failed, 'PDF', 'PDFs') })
        : t('{{amount}} abgelegt', { amount: pluralize(items.length, 'PDF', 'PDFs') })
    : uploads.busy
      ? t('{{done}} von {{items}} hochgeladen', { done, items: items.length })
      : failed > 0
        ? t('{{amount}} fehlgeschlagen', { amount: pluralize(failed, t('Upload'), t('Uploads')) })
        : t('{{amount}} hochgeladen', {
            amount: pluralize(items.length, t('Datei'), t('Dateien')),
          });
  // What goes up can be stopped; what the server makes cannot.
  const stoppable = items.some(
    (item) => !item.made && (item.status === 'waiting' || item.status === 'sending'),
  );

  return (
    <Card
      size="sm"
      role="region"
      aria-label={t('Uploads')}
      className="fixed right-6 bottom-[calc(1.5rem+var(--app-foot))] z-50 w-[min(360px,calc(100vw-32px))]"
    >
      <CardHeader>
        <CardTitle className="min-w-0 truncate" aria-live="polite">
          {title}
          {uploads.busy && total > 0 && (
            <span className="font-normal text-muted-foreground tabular-nums">
              {' '}
              | {Math.floor((sent / total) * 100)} %
            </span>
          )}
        </CardTitle>
        <CardAction className="flex">
          <Button
            aria-label={folded ? t('Uploads zeigen') : t('Uploads einklappen')}
            size="icon-sm"
            onPress={() => setFolded(!folded)}
            variant="ghost"
            title={folded ? t('Uploads zeigen') : t('Uploads einklappen')}
          >
            {folded ? <CaretUpIcon /> : <CaretDownIcon />}
          </Button>
          <Button
            aria-label={stoppable ? t('Alle Uploads abbrechen') : t('Schließen')}
            size="icon-sm"
            onPress={uploads.clear}
            variant="ghost"
            title={stoppable ? t('Alle Uploads abbrechen') : t('Schließen')}
          >
            <XIcon />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">
        {uploads.busy && total > 0 && (
          <Progress aria-label={t('Uploads')} value={(sent / total) * 100} />
        )}
        {!folded && (
          <ul className="flex max-h-[min(320px,40vh)] flex-col overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-1.5">
                <FileIcon kind="file" type={cloudFileType(item.name)} size={32} />
                <div className="flex min-w-0 flex-1 flex-col">
                  {item.node ? (
                    <InlineButton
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
                          ? t('Neue Version | {{filesize}}', {
                              filesize: formatFileSize(item.size),
                            })
                          : formatFileSize(item.size)
                        : item.made
                          ? t('Wird erstellt')
                          : item.status === 'waiting'
                            ? t('Wartet')
                            : t('{{filesize}} von {{filesize2}}', {
                                filesize: formatFileSize(item.sent),
                                filesize2: formatFileSize(item.size),
                              })}
                  </span>
                </div>
                {item.status === 'failed' && !item.made && (
                  <Button
                    aria-label={t('{{name}} noch einmal hochladen', { name: item.name })}
                    size="icon-sm"
                    onPress={() => uploads.retry(item.id)}
                    variant="ghost"
                    title={t('{{name}} noch einmal hochladen', { name: item.name })}
                  >
                    <ArrowClockwiseIcon />
                  </Button>
                )}
                {item.status === 'done' ? (
                  <CheckIcon className="size-4 shrink-0 mr-1.5 text-green-600" />
                ) : item.made ? null : (
                  <Button
                    aria-label={t('Upload von {{name}} abbrechen', { name: item.name })}
                    size="icon-sm"
                    onPress={() => uploads.cancel(item.id)}
                    variant="ghost"
                    title={t('Upload von {{name}} abbrechen', { name: item.name })}
                  >
                    <XIcon />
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
