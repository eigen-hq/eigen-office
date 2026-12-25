import { useState, type ReactNode } from 'react';
import type { CloudArea, CloudNode } from '@slider/shared';
import { CLOUD_AREA_LIST_DEPTH, cloudAccessAtLeast } from '@slider/shared';
import { useCloudHome, useCloudList, type CloudPlace } from '@/lib/api';
import { ListBox, ListBoxItem } from '@/components/ui/list-box';
import { FILES_NAME, openToWorkspace, withOwnArea } from '../lib/areas';
import { sortAreas } from '../lib/kinds';
import { AreaMark } from './AreaMark';
import { areaColor } from '@/lib/accent';
import { FileName } from './FileName';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { FolderIcon, LockSimpleIcon } from '@phosphor-icons/react';

/** A folder, an area's top, or one's own files' top. */
export interface Destination {
  parentId?: string;
  areaId?: string;
  name: string;
}

type Step =
  | { at: 'top' }
  | { at: 'own' }
  | { at: 'area'; areaId: string }
  | { at: 'folder'; folderId: string };

const TITLE = { verschieben: 'Verschieben', kopieren: 'Kopieren', ablegen: 'Ablegen' } as const;

/**
 * „Verschieben …“, „Kopieren nach …“ and „In Cloud ablegen …“: walk to where it should go and say
 * „Hierher“. It is „Dateien“ in small (the user, 2026-12-25): its top with the areas as folders, an
 * Unterbereich in its area alone, before its folders, their marks and the path as there. Places one may only look at are not offered, and a folder is never offered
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
  /** For what is no file here yet (a presentation getting its place): its name. */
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
  const top = home.data?.top;
  const areas = (withOwnArea(home.data) ?? []).filter((area) =>
    cloudAccessAtLeast(area.access, 'edit'),
  );
  const place: CloudPlace =
    step.at === 'folder'
      ? { scope: 'folder', folder: step.folderId }
      : step.at === 'own'
        ? { scope: 'folder' }
        : { scope: 'folder', area: step.at === 'area' ? step.areaId : top?.id };
  // Asked for by no area the server lists one's own files: the top waits for its place's id.
  const listing = useCloudList(workspaceId, place, step.at !== 'top' || !!top);
  const loading = step.at === 'top' && !top ? home.isPending : listing.isPending;
  const moving = new Set(nodes.map((node) => node.id));
  const folders = (listing.data?.nodes ?? []).filter(
    (node) => node.kind === 'folder' && !moving.has(node.id),
  );
  // Under one that is not offered it stands at the top: else there would be no way to it.
  const above = (area: CloudArea | undefined) => areas.find((each) => each.id === area?.parentId);

  // The area open, or the one the open folder lies in – one's own files say none.
  const areaId = step.at === 'area' ? step.areaId : listing.data?.area?.id;
  const area =
    step.at === 'top'
      ? undefined
      : step.at === 'own' || (step.at === 'folder' && listing.data && !areaId)
        ? (home.data?.ownArea ?? undefined)
        : areas.find((each) => each.id === areaId);
  const goTo = (to: CloudArea) => () =>
    setStep(to.personal ? { at: 'own' } : { at: 'area', areaId: to.id });
  /** The way here from the top, as the path in „Dateien“. */
  const path: { id: string; name: string; go: () => void }[] = [
    { id: 'top', name: FILES_NAME, go: () => setStep({ at: 'top' }) },
  ];
  for (let at = area; at && path.length <= CLOUD_AREA_LIST_DEPTH; at = above(at)) {
    path.splice(1, 0, { id: at.id, name: at.name, go: goTo(at) });
  }
  if (step.at === 'folder') {
    for (const each of listing.data?.path ?? []) {
      path.push({
        id: each.id,
        name: each.name,
        go: () => setStep({ at: 'folder', folderId: each.id }),
      });
    }
  }

  const name = path[path.length - 1]?.name ?? FILES_NAME;
  const here: Destination | null =
    step.at === 'top'
      ? top
        ? { areaId: top.id, name }
        : null
      : step.at === 'own'
        ? { name }
        : step.at === 'area'
          ? { areaId: step.areaId, name }
          : { parentId: step.folderId, name };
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
  const mayPut = cloudAccessAtLeast(listing.data?.access ?? null, 'edit');

  /** What one can go into from here, as „Dateien“ shows it: the areas that lie here, then the folders. */
  const under =
    step.at === 'folder'
      ? []
      : sortAreas(
          areas.filter((each) => above(each)?.id === (step.at === 'top' ? undefined : area?.id)),
          'name',
        );
  const rows: { id: string; label: string; mark: ReactNode; closed?: boolean; go: () => void }[] = [
    ...under.map((each) => ({
      id: each.id,
      label: each.name,
      mark: <AreaMark area={each} />,
      closed: !openToWorkspace(areas, each),
      go: goTo(each),
    })),
    ...(mayPut ? folders : []).map((folder) => ({
      id: folder.id,
      label: folder.name,
      mark: (
        <FolderIcon
          className={folder.color ? undefined : 'text-muted-foreground'}
          style={folder.color ? { color: areaColor(folder.color) } : undefined}
        />
      ),
      go: () => setStep({ at: 'folder', folderId: folder.id }),
    })),
  ];
  const first = nodes[0];

  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {/* `min-w-0`: a long name is cut, it does not widen the dialog. */}
      <DialogHeader className="min-w-0">
        <DialogTitle>{TITLE[verb]}</DialogTitle>
        <DialogDescription>
          {heading ? (
            <FileName node={{ name: heading, kind: 'file' }} />
          ) : nodes.length === 1 && first ? (
            <FileName node={first} />
          ) : (
            `${nodes.length} Elemente`
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="flex min-w-0 flex-col gap-2">
        {/* Where one is, each place over it a step back – as the path of „Dateien“. */}
        <Breadcrumb aria-label="Wohin">
          <BreadcrumbList>
            {path.map((each, index) => (
              <BreadcrumbItem key={each.id} id={each.id} className="min-w-0">
                {index < path.length - 1 ? (
                  <BreadcrumbLink onPress={each.go} className="cursor-pointer truncate">
                    {each.name}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate">{each.name}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
        {loading ? (
          <div aria-busy className="h-72 p-1">
            {[0, 1, 2].map((row) => (
              <span key={row} className="flex h-8 items-center gap-2 pl-1.5">
                <Skeleton className="size-6" />
                <Skeleton className="h-4 w-40" />
              </span>
            ))}
          </div>
        ) : listing.isError ? (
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
            aria-label={name}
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
              <ListBoxItem id={row.id} textValue={row.label}>
                {/* As wide as an area's mark: every name starts at one line. */}
                <span className="flex size-6 shrink-0 items-center justify-center">{row.mark}</span>
                <span className="min-w-0 truncate">{row.label}</span>
                {row.closed && (
                  <LockSimpleIcon
                    className="size-3.5 text-muted-foreground"
                    aria-label="Nur für seine Personen"
                    role="img"
                  />
                )}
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
      <DialogFooter>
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
