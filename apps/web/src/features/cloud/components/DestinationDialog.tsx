import { useState, type ReactNode } from 'react';
import type { CloudNode } from '@slider/shared';
import { cloudAccessAtLeast } from '@slider/shared';
import { useCloudHome, useCloudList, type CloudPlace } from '@/lib/api';
import { Icon } from '@/components/icon';
import { ListBox, ListBoxItem } from '@/ui/ListBox';
import { areaTree } from '../lib/areas';
import { AreaDot } from './AreaDot';
import { Button } from '@/components/ui/button';
import { InlineButton } from '@/components/ui/link';
import { Spinner } from '@/components/ui/spinner';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** A folder, an area's top, or one's own files' top. */
export interface Destination {
  parentId?: string;
  areaId?: string;
  name: string;
}

type Step =
  | { at: 'top' }
  | { at: 'own' }
  | { at: 'area'; areaId: string; name: string }
  | { at: 'folder'; folderId: string };

/**
 * „Verschieben …“, „Kopieren nach …“ and „In Cloud ablegen …“: walk to where it should go – one's own files, an area,
 * a folder in either – and say „Hierher“. Places one may only look at are not offered, and a
 * folder is never offered itself or anything inside it.
 */
export function DestinationDialog({
  workspaceId,
  nodes,
  heading,
  verb,
  pending,
  error,
  onPick,
  onClose,
}: {
  workspaceId: string;
  nodes: readonly CloudNode[];
  /** For what is no file here yet (a presentation getting its place): the title to show. */
  heading?: string;
  /** „verschieben“, „kopieren“, or „ablegen“ (something new filed there: an export). */
  verb: 'verschieben' | 'kopieren' | 'ablegen';
  pending: boolean;
  error?: string | null;
  onPick: (destination: Destination) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ at: 'top' });
  const home = useCloudHome(workspaceId);
  const place: CloudPlace =
    step.at === 'folder'
      ? { scope: 'folder', folder: step.folderId }
      : step.at === 'area'
        ? { scope: 'folder', area: step.areaId }
        : { scope: 'folder' };
  const listing = useCloudList(workspaceId, place, step.at !== 'top');
  const moving = new Set(nodes.map((node) => node.id));
  const folders = (listing.data?.nodes ?? []).filter(
    (node) => node.kind === 'folder' && !moving.has(node.id),
  );
  const areas = areaTree(
    (home.data?.areas ?? []).filter((area) => cloudAccessAtLeast(area.access, 'edit')),
  );
  const first = nodes[0];
  const title = heading
    ? heading
    : nodes.length === 1 && first
      ? `„${first.name}“ ${verb}`
      : `${nodes.length} Elemente ${verb}`;

  const here: Destination | null =
    step.at === 'top'
      ? null
      : step.at === 'own'
        ? { name: 'Meine Dateien' }
        : step.at === 'area'
          ? { areaId: step.areaId, name: step.name }
          : { parentId: step.folderId, name: listing.data?.folder?.name ?? '' };
  // Already there: moving would change nothing.
  const same =
    verb === 'verschieben' &&
    here !== null &&
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        (node.parentId ?? null) === (here.parentId ?? null) &&
        (here.parentId
          ? true
          : (node.areaId ?? null) === (here.areaId ?? null) && node.parentId === null),
    );
  const mayPut = step.at !== 'top' && cloudAccessAtLeast(listing.data?.access ?? null, 'edit');

  /** What one can go into from here: one's own files and the areas, or a place's folders. */
  const rows: {
    id: string;
    label: string;
    icon: ReactNode;
    depth?: number;
    into?: boolean;
    go: () => void;
  }[] =
    step.at === 'top'
      ? [
          {
            id: 'own',
            label: 'Meine Dateien',
            icon: <Icon name="home" size={16} />,
            go: () => setStep({ at: 'own' }),
          },
          ...areas.map(({ area, depth }) => ({
            id: area.id,
            label: area.name,
            depth,
            icon: (
              <span className="flex size-5 items-center justify-center">
                <AreaDot color={area.color} />
              </span>
            ),
            go: () => setStep({ at: 'area', areaId: area.id, name: area.name }),
          })),
        ]
      : folders.map((folder) => ({
          id: folder.id,
          label: folder.name,
          icon: <Icon name="folder" size={16} />,
          into: true,
          go: () => setStep({ at: 'folder', folderId: folder.id }),
        }));

  const up = () => {
    if (step.at !== 'folder' || !listing.data) return setStep({ at: 'top' });
    const path = listing.data.path;
    const parent = path[path.length - 2];
    if (parent) return setStep({ at: 'folder', folderId: parent.id });
    const area = listing.data.area;
    setStep(area ? { at: 'area', areaId: area.id, name: area.name } : { at: 'own' });
  };

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      // shadcn's box, wide enough for our forms.
      className="max-h-[calc(100dvh-32px)] overflow-y-auto overscroll-contain sm:max-w-[480px]"
    >
      <DialogHeader className="pr-8">
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <div className="flex h-7 min-w-0 items-center gap-1.5 text-body text-fg-subtle">
          {step.at === 'top' ? (
            <span>Wohin?</span>
          ) : (
            <>
              <InlineButton size="body" onPress={up}>
                <Icon name="arrowBack" size={16} data-icon="inline-start" />
                Zurück
              </InlineButton>
              <Icon name="chevronRight" size={16} className="shrink-0" />
              <span className="truncate font-medium text-fg">{here?.name}</span>
            </>
          )}
        </div>
        {step.at !== 'top' && listing.isPending ? (
          <div aria-busy className="-mx-1 flex h-72 flex-col gap-0.5">
            {[0, 1, 2].map((row) => (
              <span key={row} className="px-2 py-2.5">
                <span className="skeleton block h-4 w-40 rounded-mark" />
              </span>
            ))}
          </div>
        ) : step.at !== 'top' && listing.isError ? (
          <div className="flex h-72 flex-col items-center justify-center gap-2 text-body text-fg-subtle">
            Die Ordner ließen sich nicht laden.
            <Button variant="ghost" onPress={() => void listing.refetch()}>
              Erneut versuchen
            </Button>
          </div>
        ) : (
          // The places to go into: React Aria's list box – ↑ ↓ and the first letters walk it, a
          // click or Enter goes in.
          <ListBox
            aria-label={here?.name ?? 'Wohin?'}
            items={rows}
            onAction={(key) => rows.find((row) => row.id === key)?.go()}
            renderEmptyState={() => (
              <span className="flex h-full items-center justify-center text-body text-fg-subtle">
                Keine weiteren Ordner
              </span>
            )}
            className="-mx-1 flex h-72 flex-col gap-0.5 p-0 outline-none"
          >
            {(row) => (
              <ListBoxItem
                id={row.id}
                textValue={row.label}
                style={row.depth ? { paddingLeft: 8 + row.depth * 16 } : undefined}
                className="shrink-0 py-1.5 pr-2 pl-2 data-hovered:bg-accent"
              >
                {row.icon}
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                {row.into && <Icon name="chevronRight" size={16} className="text-fg-faint" />}
              </ListBoxItem>
            )}
          </ListBox>
        )}
        {error && (
          <p role="alert" className="text-body text-danger">
            {error}
          </p>
        )}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" onPress={onClose} size="lg">
          Abbrechen
        </Button>
        <Button
          isPending={pending}
          isDisabled={!here || !mayPut || same}
          title={same ? 'Liegt schon hier' : undefined}
          onPress={() => here && onPick(here)}
          size="lg"
        >
          {pending && <Spinner data-icon="inline-start" />}
          {verb === 'verschieben'
            ? 'Hierher verschieben'
            : verb === 'kopieren'
              ? 'Hierher kopieren'
              : 'Hier ablegen'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
