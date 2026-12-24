import { useState, type ReactNode } from 'react';
import type { CloudArea, CloudNode } from '@slider/shared';
import { cloudAccessAtLeast } from '@slider/shared';
import { useCloudHome, useCloudList, type CloudPlace } from '@/lib/api';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { ownAreaName, withOwnArea } from '../lib/areas';
import { AreaMark } from './AreaMark';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeftIcon, CaretRightIcon, FolderIcon, HouseIcon } from '@phosphor-icons/react';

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
 * a folder in either – and say „Hierher“. As in „Dateien“ an Unterbereich lies in its area alone,
 * before its folders. Places one may only look at are not offered, and a folder is never offered
 * itself or anything inside it.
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
  const top = home.data?.top;
  const areas = (withOwnArea(home.data) ?? []).filter((area) =>
    cloudAccessAtLeast(area.access, 'edit'),
  );
  // Under one that is not offered it stands at the top: else there would be no way to it.
  const above = (area: CloudArea | undefined) => areas.find((each) => each.id === area?.parentId);
  const areasIn = (parentId: string | undefined) =>
    areas.filter((area) => !area.personal && above(area)?.id === parentId);
  const areaRow = (area: CloudArea) => ({
    id: area.id,
    label: area.name,
    icon: (
      <span className="flex size-5 items-center justify-center">
        <AreaMark area={area} />
      </span>
    ),
    go: () => setStep({ at: 'area', areaId: area.id, name: area.name }),
  });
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
        ? { name: ownAreaName(home.data) }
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

  /** What one can go into from here: one's own files and the areas, or a place's areas and folders. */
  const rows: {
    id: string;
    label: string;
    icon: ReactNode;
    into?: boolean;
    go: () => void;
  }[] =
    step.at === 'top'
      ? [
          // The top of „Dateien“, in no area.
          ...(top && cloudAccessAtLeast(top.access, 'edit')
            ? [
                {
                  id: top.id,
                  label: top.name,
                  icon: <FolderIcon className="size-4 shrink-0" />,
                  go: () => setStep({ at: 'area', areaId: top.id, name: top.name }),
                },
              ]
            : []),
          {
            id: 'own',
            label: ownAreaName(home.data),
            icon: <HouseIcon className="size-4 shrink-0" />,
            go: () => setStep({ at: 'own' }),
          },
          ...areasIn(undefined).map(areaRow),
        ]
      : [
          ...(step.at === 'folder'
            ? []
            : areasIn(step.at === 'own' ? home.data?.ownArea?.id : step.areaId).map((area) => ({
                ...areaRow(area),
                into: true,
              }))),
          ...folders.map((folder) => ({
            id: folder.id,
            label: folder.name,
            icon: <FolderIcon className="size-4 shrink-0" />,
            into: true,
            go: () => setStep({ at: 'folder', folderId: folder.id }),
          })),
        ];

  const up = () => {
    if (step.at === 'area') {
      const over = above(areas.find((each) => each.id === step.areaId));
      if (over?.personal) return setStep({ at: 'own' });
      return setStep(over ? { at: 'area', areaId: over.id, name: over.name } : { at: 'top' });
    }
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
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <div className="flex h-7 min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          {step.at === 'top' ? (
            <span>Wohin?</span>
          ) : (
            <>
              <Button variant="link" onPress={up}>
                <ArrowLeftIcon data-icon="inline-start" />
                Zurück
              </Button>
              <CaretRightIcon className="size-4 shrink-0" />
              <span className="truncate font-medium text-foreground">{here?.name}</span>
            </>
          )}
        </div>
        {step.at !== 'top' && listing.isPending ? (
          <div aria-busy className="flex h-72 flex-col gap-0.5">
            {[0, 1, 2].map((row) => (
              <span key={row} className="px-2 py-2.5">
                <Skeleton className="h-4 w-40" />
              </span>
            ))}
          </div>
        ) : step.at !== 'top' && listing.isError ? (
          <div className="flex h-72 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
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
              <span className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Keine weiteren Ordner
              </span>
            )}
            className="h-72"
          >
            {(row) => (
              <ListBoxItem id={row.id} textValue={row.label} className="shrink-0">
                {row.icon}
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                {row.into && <CaretRightIcon className="text-muted-foreground" />}
              </ListBoxItem>
            )}
          </ListBox>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" onPress={onClose}>
          Abbrechen
        </Button>
        <Button
          isPending={pending}
          isDisabled={!here || !mayPut || same}
          title={same ? 'Liegt schon hier' : undefined}
          onPress={() => here && onPick(here)}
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
