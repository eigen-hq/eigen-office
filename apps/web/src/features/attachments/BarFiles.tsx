import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CameraIcon, PaperclipIcon } from '@phosphor-icons/react';
import { BarActions } from '@/components/bar-actions';
import { PanelPresence } from '@/components/motion';
import { PageAction } from '@/components/page-action';
import { FileTrigger } from '@/components/ui/file-trigger';
import { onSidePanelMoved } from '@/lib/page-give';
import { useBarActions } from '@/lib/path-end';
import { CameraTray } from './CameraTray';
import { canShareScreen } from './media/lib/recording';
import type { Attachments } from './useAttachments';
import { t } from '@/lib/i18n';

/**
 * On a phone, in the bar beside the folded one (the user, 2026-12-25): the camera, live under the
 * field (`CameraTray`) – what it takes is on the message being written. Where the browser shows none,
 * the phone's own. Beside it the clip, for any file (the user, 2026-12-28). Elsewhere that one stands in
 * the field.
 */
export function BarFiles({ files }: { files: Attachments }) {
  const system = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const inBar = useBarActions() !== null;
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // The recorder stands at the field: opened once the camera is down and the field back in its place.
  const screenNext = useRef(false);
  // A thread or a profile comes up as a sheet where it stands.
  useEffect(() => (open ? onSidePanelMoved(() => setOpen(false)) : undefined), [open]);
  if (!files.enabled) return null;
  return (
    <>
      {/* Not in the bar: what stands there counts as one of its places. */}
      <FileTrigger ref={system} camera accept={['image/*', 'video/*']} onFiles={files.add} />
      <FileTrigger ref={picker} multiple onFiles={files.add} />
      {inBar && (
        <BarActions>
          <PageAction
            icon={<CameraIcon />}
            label={t('Foto oder Video aufnehmen')}
            word={t('Kamera')}
            className="order-1"
            onPress={() => {
              if ('mediaDevices' in navigator) setOpen(true);
              else system.current?.click();
            }}
          />
          <PageAction
            icon={<PaperclipIcon />}
            label={t('Datei anhängen')}
            word={t('Anhang')}
            className="order-1"
            onPress={() => picker.current?.click()}
          />
        </BarActions>
      )}
      {/* Out of the page: what glides with the keyboard would take it along. */}
      {createPortal(
        <PanelPresence
          onGone={() => {
            if (screenNext.current) files.setFilming('screen');
            screenNext.current = false;
          }}
        >
          {open && (
            <CameraTray
              onFiles={files.add}
              onClose={close}
              onSystem={() => system.current?.click()}
              onScreen={
                canShareScreen()
                  ? () => {
                      screenNext.current = true;
                      close();
                    }
                  : undefined
              }
            />
          )}
        </PanelPresence>,
        document.body,
      )}
    </>
  );
}
