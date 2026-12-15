import type { SyncError } from '@slider/shared';
import { useId } from 'react';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import {
  cn,
  Icon,
  iconButtonClasses,
  PopoverPanel,
  Spinner,
  Tooltip,
  usePopover,
  type IconName,
} from '@/ui';
import { bannerSyncError, isLoginError, syncErrorTitle } from './lib/revision-changes';
import { useRevisionData } from '../state/revision-data';

const relativeOrJustNow = (iso: string) => {
  const text = formatRelativeTime(iso);
  return text === 'jetzt' ? 'gerade eben' : text;
};

/**
 * How pulling a linked deck's file is doing, as one small icon next to the comment filter –
 * nothing above the track, so no slide or pin is ever covered: a spinner while a new version
 * is being taken over, a danger icon when it failed (Figma A3). Clicking the
 * icon tells what is going on, which version is still shown and – where the viewer can fix
 * it – the one action that does. A new version that loaded fine is a notice of its own
 * (`RevisionNotice`).
 */
export function SyncStatus() {
  const { sync, isLinked } = useRevisionData();
  const error = bannerSyncError(sync, isLinked);
  if (error) return <SyncErrorStatus error={error} />;
  if (!sync?.pending) return null;

  return (
    <Tooltip
      align="start"
      maxWidth="none"
      className="shrink-0"
      label={
        <>
          <span className="block">Neue Version wird übernommen …</span>
          {sync.pendingSince && (
            <span className="block text-fg-subtle">
              Seit {formatRelativeTime(sync.pendingSince)}
            </span>
          )}
        </>
      }
    >
      <span
        role="status"
        tabIndex={0}
        aria-label="Neue Version wird übernommen"
        className="flex size-8 items-center justify-center rounded-control text-fg-subtle"
      >
        <Spinner size={16} />
      </span>
    </Tooltip>
  );
}

function SyncErrorStatus({ error }: { error: SyncError }) {
  const { revisionNumber } = useRevisionData();
  const { open, wrapperRef, triggerProps, panelRef, panelId } = usePopover({ hasPopup: 'dialog' });
  const titleId = useId();

  const icon: IconName =
    isLoginError(error.code) || error.code === 'access_revoked' ? 'lock' : 'warning';
  const title = syncErrorTitle(error.code);

  return (
    <div ref={wrapperRef} className={cn('relative shrink-0', open && 'z-(--z-raised)')}>
      <Tooltip align="start" maxWidth="none" decorative disabled={open} label={title}>
        <button
          type="button"
          aria-label={title}
          {...triggerProps}
          className={cn(
            iconButtonClasses({ size: 'sm' }),
            'text-danger hover:text-danger aria-expanded:text-danger',
          )}
        >
          <Icon name={icon} size={18} />
        </button>
      </Tooltip>

      {open && (
        <PopoverPanel
          ref={panelRef}
          id={panelId}
          as="section"
          role="dialog"
          aria-labelledby={titleId}
          side="top"
          padding="lg"
          className="w-72 max-w-[calc(100vw-32px)] gap-1"
        >
          <p id={titleId} className="text-sm font-medium text-fg">
            {title}
          </p>
          <p className="text-xs leading-4 text-fg-muted">{error.message}</p>
          <p className="text-caption text-fg-subtle" title={formatDateTime(error.at)}>
            Du siehst weiterhin Version {revisionNumber} | {relativeOrJustNow(error.at)}
          </p>
        </PopoverPanel>
      )}
    </div>
  );
}
