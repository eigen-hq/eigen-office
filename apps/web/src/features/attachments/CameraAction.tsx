import { useRef } from 'react';
import { CameraIcon } from '@phosphor-icons/react';
import { BarActions } from '@/components/bar-actions';
import { PageAction } from '@/components/page-action';
import { FileTrigger } from '@/components/ui/file-trigger';
import { useBarActions } from '@/lib/path-end';
import type { Attachments } from './useAttachments';

/**
 * On a phone, right in the bar beside the folded one (the user, 2026-12-25): the system's camera, a
 * photo or a video – taken, it is on the message being written. Elsewhere there is the field's clip.
 */
export function CameraAction({ files }: { files: Attachments }) {
  const camera = useRef<HTMLInputElement>(null);
  const inBar = useBarActions() !== null;
  if (!files.enabled) return null;
  return (
    <>
      {/* Not in the bar: what stands there counts as one of its places. */}
      <FileTrigger ref={camera} camera accept={['image/*', 'video/*']} onFiles={files.add} />
      {inBar && (
        <BarActions>
          <PageAction
            icon={<CameraIcon />}
            label="Foto oder Video aufnehmen"
            word="Kamera"
            className="order-last"
            onPress={() => camera.current?.click()}
          />
        </BarActions>
      )}
    </>
  );
}
