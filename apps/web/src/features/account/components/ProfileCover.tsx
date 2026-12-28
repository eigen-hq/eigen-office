import { useOwnCover } from '@/features/chat';
import { CoverPicture } from '@/features/cloud';
import { PictureChange } from '@/components/picture-change';
import { useSettingHit } from '@/components/settings';
import { PAGE_ROW_INSET } from '@/lib/page-row';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';

/**
 * The picture the others see over their chat with one, at the top of „Profil“ (the user,
 * 2026-12-28) – drawn as over the chat, changed on it. Each workspace has its own.
 */
export function ProfileCover({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const { cover, choices, picker, uploading } = useOwnCover(workspaceId, userId, showToast);
  const hit = useSettingHit('Profil Titelbild Bild Kopf Chat Hintergrund');
  return (
    <div data-setting-row={hit ? '' : undefined} className={cn(PAGE_ROW_INSET, !hit && 'hidden')}>
      <div className="relative isolate h-26 overflow-hidden rounded-lg">
        {cover && <CoverPicture cover={cover} />}
        <PictureChange
          label="Titelbild ändern"
          title="Steht oben im Chat mit dir"
          actions={choices}
          busy={uploading}
          className="rounded-lg"
        />
      </div>
      {picker}
    </div>
  );
}
