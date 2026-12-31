import {
  createContext,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import {
  API_PREFIX,
  cloudAccessAtLeast,
  cloudExtension,
  canBeSlideTemplate,
  cloudPaths,
  PRODUCT_NAME,
  type CloudArea,
  type CloudBatchResult,
  type CloudHome,
  type CloudListing,
  type CloudNode,
  type Workspace,
} from '@slider/shared';
import { dissolve, takeOut } from '@/components/motion';
import {
  cloudKeys,
  leavingLists,
  useArchiveCloudArea,
  useCloudHome,
  useCopyCloudNodes,
  useCreateCloudFolder,
  useDeleteCloudArea,
  useColorCloudNode,
  useEmptyCloudTrash,
  useMoveCloudNodes,
  usePurgeCloudNodes,
  useRestoreCloudNodes,
  useRenameCloudNode,
  usePinCloudNode,
  useStarCloudNode,
  useTemplateCloudNode,
  useTrashCloudNodes,
  useMailAccounts,
} from '@/lib/api';
import { saveFrom } from '@/lib/api-client';
import { CLOUD_FILE_PARAM, routes, SIDE_PANEL_PARAMS } from '@/lib/routes';
import { useAccount } from '@/features/auth';
import { handToNewMail, NEW_MAIL } from '@/features/chat';
import { AreaDialog } from '../components/AreaDialog';
import { AreaPeopleDialog } from '../components/AreaPeopleDialog';
import { isApplePlatform } from '@/lib/platform';
import { showToast, type ShowToast as Notify } from '@/lib/toast';
import type { FetchState } from '../components/Fetching';
import { FolderColorDialog } from '../components/FolderColorDialog';
import { DestinationDialog, type Destination } from '../components/DestinationDialog';
import { ShareDialog } from '../components/ShareDialog';
import { UploadTray } from '../components/UploadTray';
import { appFor } from '../lib/kinds';
import { pageTitle } from '../lib/pages';
import { areaTabOf, ownAreaName, withClosedAreas, type AreaTab } from '../lib/areas';
import { cloudBridge, useComputerChanged, useOnThisComputer } from '../lib/computer';
import { carriedNodes, TAB_DROP_EVENT } from '@/lib/cloud-drag';
import { pickFromDisk, type PickedFile, type UploadTarget } from '../lib/upload';
import { useUploads } from './useUploads';
import { shownName, useShowExtensions } from './useShowExtensions';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { type MenuAction } from '@/components/action-menu';
import {
  ArrowSquareOutIcon,
  ClockCounterClockwiseIcon,
  CloudIcon,
  CopyIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  ExportIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  InfoIcon,
  PaletteIcon,
  PencilSimpleIcon,
  PresentationIcon,
  PushPinIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { said, t } from '@/lib/i18n';

/** Where something new goes; `name` is what the place is called, for messages. */
export interface CloudTarget extends UploadTarget {
  name: string;
}

/**
 * The presentations and text documents of which the server makes a PDF (`cloud/pictures.ts`
 * `toPdf`) – „Als PDF ablegen“. PowerPoint and RTF files are not among them (gone 2026-12-01):
 * they stay files with their icon, to download.
 */
const PDF_ABLE = new Set(['odp', 'odt']);
const pdfAble = (node: CloudNode) => PDF_ABLE.has(cloudExtension(node.name));

type DialogState =
  /** `leaving`: moved from it, it goes before the files do (`dissolve`). */
  | { kind: 'place'; nodes: CloudNode[]; copy: boolean; leaving?: boolean }
  | { kind: 'share'; node: CloudNode }
  | { kind: 'color'; node: CloudNode }
  | { kind: 'purge'; nodes: CloudNode[] }
  | { kind: 'emptyTrash' }
  | { kind: 'area'; area: CloudArea }
  | { kind: 'areaPeople'; area: CloudArea }
  | { kind: 'deleteArea'; area: CloudArea };

/** Everything a page of Cloud does with files – one behaviour on every page. */
export interface CloudUi {
  workspace: Workspace;
  userId: string;
  home: CloudHome | undefined;
  /** One's own files' top – where things go when no folder or area is open – by its area's name. */
  ownFiles: CloudTarget;
  notify: Notify;
  /** Where what is new or pasted goes: the open folder or area, else one's own files. */
  setPlace: (place: CloudTarget | null) => void;
  /**
   * The side bar's row the open page lies under where its address does not say it – an area's
   * agent or folder: its area's row is lit, not „Agenten“ or none. `null`: the address decides.
   */
  barRow: string | null;
  setBarRow: (row: string | null) => void;
  /** What is being dragged inside the page – a folder or an area it is dropped on takes it. */
  dragged: () => readonly CloudNode[];
  setDragged: (nodes: readonly CloudNode[]) => void;
  /**
   * Opened where it belongs: a folder here, a page in Cloud, any other file in its app on the
   * computer (Cloud's app) – in the browser it is downloaded.
   */
  open: (node: CloudNode) => void;
  /** The files „Öffnen“ is fetching right now, and those that just arrived – drawn on the file. */
  fetching: ReadonlyMap<string, FetchState>;
  /** „Info“: the panel beside the page. `replace`: in the history's place of the one before (↑/↓). */
  openFile: (nodeId: string, replace?: boolean) => void;
  /** The menu of one file or folder, or of several picked together. */
  actionsFor: (nodes: readonly CloudNode[]) => MenuAction[];
  share: (node: CloudNode) => void;
  /** „Umbenennen“: the name turns into a field where it stands – in the list, or over the open file. */
  rename: (node: CloudNode) => void;
  /** `fresh`: a folder just made – its field starts empty, the name it got as the hint. */
  renaming: { id: string; where: 'list' | 'preview'; fresh?: boolean } | null;
  /** The field is done: with `name` the new one (shown at once, a refusal toasts), else as it was. */
  endRename: (node?: CloudNode, name?: string) => void;
  /** Dropped onto a folder or an area: moved there at once. */
  moveInto: (nodes: readonly Pick<CloudNode, 'id'>[], destination: Destination) => void;
  /** Dropped here out of another page of the app (`@/lib/cloud-drag`): what that drag carried. */
  takeFrom: (carried: string, destination: Destination) => void;
  /** A drag out of this page ended on another: the lists here ask again. */
  sentAway: () => void;
  /**
   * „Löschen“: into the trash at once, not asked (the user, 2026-12-22) – „Papierkorb“ brings it
   * back. `onTrashed`: leave a page that went.
   */
  trash: (nodes: readonly CloudNode[], onTrashed?: () => void) => void;
  /**
   * Deleted here a moment ago, until brought back – here, or elsewhere (another tab, an agent): a
   * fresh list has it again. No details are asked for or kept for them.
   */
  gone: { has: (id: string) => boolean };
  /**
   * What the server refuses stays in „Papierkorb“ with its reason beside its name (`refused`),
   * without a toast.
   */
  restore: (nodes: readonly CloudNode[]) => void;
  purge: (nodes: readonly CloudNode[]) => void;
  /**
   * Why „Wiederherstellen“ or „Endgültig löschen“ left a file or folder in the
   * „Papierkorb“ (by its id) – drawn beside its name until it is acted on again.
   */
  refused: ReadonlyMap<string, string>;
  /**
   * The „Papierkorb“ is on screen: refusals are drawn there (`refused`) instead of toasted, as
   * elsewhere. Returns its end – left, what was refused is not said any more.
   */
  showRefused: () => () => void;
  emptyTrash: () => void;
  download: (nodes: readonly CloudNode[]) => void;
  /** Made at once as „Neuer Ordner“; where this page shows it, its name is a field right away. */
  newFolder: (target: CloudTarget) => void;
  upload: (files: readonly PickedFile[], target: CloudTarget) => void;
  pickAndUpload: (target: CloudTarget, folder?: boolean) => void;
  /**
   * A new area – under `parent`, when given: a row in the side bar where it will stand, its name
   * typed there (`NewAreaRow`), not a dialog.
   */
  newArea: (parent?: CloudArea) => void;
  /** The new area being typed in the side bar: under the area `parentId` (`null`: at the top). */
  areaDraft: { parentId: string | null } | null;
  endAreaDraft: () => void;
  /**
   * „Umbenennen“ (the user, 2026-12-21): its row in the column turns its name into the field a new
   * one's is typed in (`AreaNameInput`) – the same row, only its name editable; in a narrow window
   * in the list of areas.
   */
  renameArea: (area: CloudArea) => void;
  /** The area whose name is being typed in its row (`renameArea`). */
  areaNaming: string | null;
  endAreaNaming: () => void;
  /** „Zugriff …“: who sees it (`AreaDialog`). */
  editArea: (area: CloudArea) => void;
  areaPeople: (area: CloudArea) => void;
  /** Into „Archiv“ or out of it, for everyone, with the areas under it. */
  archiveArea: (area: CloudArea, archived: boolean) => void;
  deleteArea: (area: CloudArea) => void;
  /** Which of „Bereiche“'s lists shows, in the column and on the page alone: one choice. */
  areaTab: AreaTab;
  setAreaTab: (tab: AreaTab) => void;
}

const CloudContext = createContext<CloudUi | null>(null);

export function useCloud(): CloudUi {
  const ui = use(CloudContext);
  if (!ui) throw new Error('useCloud must be used below <CloudProvider>');
  return ui;
}

/**
 * A part of a page that opens some files its own way – the notes among the notes (`NotesPage`),
 * not through the page's own address and back. `open` answers whether it took the file.
 */
export function OpensHere({
  open,
  children,
}: {
  open: (node: CloudNode) => boolean;
  children: ReactNode;
}) {
  const ui = useCloud();
  const value = useMemo(
    () => ({ ...ui, open: (node: CloudNode) => void (open(node) || ui.open(node)) }),
    [ui, open],
  );
  return <CloudContext value={value}>{children}</CloudContext>;
}

const named = (nodes: readonly { name: string }[], said: string) => {
  const [first] = nodes;
  return `${nodes.length === 1 && first ? `„${first.name}“` : t('{{nodes}} Elemente', { nodes: nodes.length })} ${said}`;
};

/** A page: a Markdown file, a note or among the files (a drawing on one is its own file). */
const isPage = (node: CloudNode) => node.kind === 'file' && pageTitle(node.name) !== node.name;

/** As the lists show it: a page by its title, a file without its ending unless that is asked for. */
const askedName = (node: CloudNode, extensions: boolean) =>
  isPage(node) ? pageTitle(node.name) : shownName(node, extensions);

/** A list fetched this long after a delete was asked after it too – one in flight then may not be. */
const GONE_SETTLE_MS = 2000;

const without = <T,>(map: ReadonlyMap<string, T>, ids: readonly string[]) =>
  new Map([...map].filter(([id]) => !ids.includes(id)));

/** What a request that failed as a whole says – about each it asked for. */
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What went through, and – when the server left some out – how many it did not and why. */
const withSkipped = (done: string, skipped: readonly { reason: string }[]) => {
  const [first] = skipped;
  return first
    ? t('{{done}}, {{skipped}} nicht: {{reason}}', {
        done,
        skipped: skipped.length,
        reason: said(first.reason),
      })
    : done;
};

/** Moving or copying left some out: why – after what went, if any did. */
const saySkipped = (
  went: readonly { name: string }[],
  done: string,
  skipped: readonly { reason: string }[],
) => {
  const [first] = skipped;
  if (first)
    showToast(
      went.length === 0 ? said(first.reason) : withSkipped(named(went, done), skipped),
      'danger',
    );
};

export function CloudProvider({
  workspace,
  onAreaDraft,
  children,
}: {
  workspace: Workspace;
  /** A new area is being typed: the side bar, where it stands, is to be seen. */
  onAreaDraft?: () => void;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // Whether one has a mailbox here – „Per Mail senden“ then (as Cloud's „Mail“ asks it anyway).
  const hasMailbox = (useMailAccounts(workspace.id).data?.length ?? 0) > 0;
  const [, setSearchParams] = useSearchParams();
  const { user } = useAccount();
  const home = useCloudHome(workspace.id).data;
  const ownName = ownAreaName(home);
  const ownFiles = useMemo<CloudTarget>(() => ({ name: ownName }), [ownName]);
  const uploads = useUploads(workspace.id);
  // Only what the pages need of it: `uploads` itself is new at every step of an upload, and would
  // draw every list again with it.
  const { add: addUploads, makePdfs } = uploads;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const areasUnder =
    dialog?.kind === 'deleteArea' &&
    (withClosedAreas(home) ?? []).some((area) => area.parentId === dialog.area.id);
  const [areaDraft, setAreaDraft] = useState<CloudUi['areaDraft']>(null);
  const [areaNaming, setAreaNaming] = useState<string | null>(null);
  const [areaTab, setAreaTab] = useState<AreaTab>('areas');
  const showAreaDraft = useEffectEvent(() => onAreaDraft?.());
  // Its row shown – the column beside, or the list of areas in a narrow window (`onAreaDraft`).
  useEffect(() => {
    if (areaDraft || areaNaming) showAreaDraft();
  }, [areaDraft, areaNaming]);
  // Under the workspace's own means at the top: every area stands under it.
  const newArea = useCallback((parent?: CloudArea) => {
    setAreaNaming(null);
    setAreaTab('areas');
    setAreaDraft({ parentId: parent?.id ?? null });
  }, []);
  const endAreaDraft = useCallback(() => setAreaDraft(null), []);
  const endAreaNaming = useCallback(() => setAreaNaming(null), []);
  const extensions = useShowExtensions();
  const [place, setPlace] = useState<CloudTarget | null>(null);
  const [barRow, setBarRow] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<CloudUi['renaming']>(null);
  // Each with when the server had it deleted (`null` while asked): only a list fetched later than
  // that tells it is back. The time in a ref: the pages, and every row with them, are drawn again
  // only as something is gone or back, not once more for the server's answer.
  const [gone, setGone] = useState<ReadonlyMap<string, number | null>>(() => new Map());
  const goneAt = useRef(gone);
  const keepGone = useCallback((next: ReadonlyMap<string, number | null>) => {
    const was = goneAt.current;
    goneAt.current = next;
    if (next.size !== was.size || [...next.keys()].some((id) => !was.has(id))) setGone(next);
  }, []);
  const [refused, setRefused] = useState<ReadonlyMap<string, string>>(() => new Map());
  const trashShown = useRef(false);
  const showRefused = useCallback(() => {
    trashShown.current = true;
    return () => {
      trashShown.current = false;
      setRefused(new Map());
    };
  }, []);
  const rename = useCallback((node: CloudNode) => {
    // A file open over the list: its name up there is the one in view.
    const open = new URLSearchParams(window.location.search).get(CLOUD_FILE_PARAM) === node.id;
    setRenaming({ id: node.id, where: open ? 'preview' : 'list' });
  }, []);
  const draggedNodes = useRef<readonly CloudNode[]>([]);
  const dragged = useCallback(() => draggedNodes.current, []);
  const setDragged = useCallback((nodes: readonly CloudNode[]) => {
    draggedNodes.current = nodes;
  }, []);
  const [confirmName, setConfirmName] = useState('');
  const close = () => {
    setDialog(null);
    setConfirmName('');
    // What a confirm dialog said went wrong is not the next one's.
    emptyTrashNow.reset();
    deleteAreaNow.reset();
  };

  const createFolder = useCreateCloudFolder(workspace.id);
  const renameNode = useRenameCloudNode(workspace.id);
  const pinNode = usePinCloudNode(workspace.id);
  const starNode = useStarCloudNode(workspace.id);
  const moveNodes = useMoveCloudNodes(workspace.id);
  const copyNodes = useCopyCloudNodes(workspace.id);
  const trashNodes = useTrashCloudNodes(workspace.id);
  const restoreNodes = useRestoreCloudNodes(workspace.id);
  const purgeNodes = usePurgeCloudNodes(workspace.id);
  const emptyTrashNow = useEmptyCloudTrash(workspace.id);
  const colorNode = useColorCloudNode(workspace.id);
  const deleteAreaNow = useDeleteCloudArea(workspace.id);
  const { mutate: archiveNow } = useArchiveCloudArea(workspace.id);
  // A mutation's object is new at each render, its `mutate` stays: callbacks hang on the latter, or
  // the whole Cloud context (`ui`) changed with every render and every page under it drew again.
  const { mutateAsync: mutateTrash } = trashNodes;
  const { mutateAsync: moveNow } = moveNodes;
  const { mutate: pinNow } = pinNode;
  const { mutateAsync: starNow } = starNode;
  const { mutateAsync: templateNow } = useTemplateCloudNode(workspace.id);
  const { mutate: renameNow } = renameNode;

  const failed = useCallback((error: Error) => showToast(error.message, 'danger'), []);
  const archiveArea = useCallback(
    (area: CloudArea, archived: boolean) => {
      archiveNow({ id: area.id, archived }, { onError: failed });
      if (!archived) return;
      // On it, or on one that goes along: to the area above it, else to the list, as when deleted.
      const path = window.location.pathname;
      const on = [area, ...(home?.areas ?? []).filter((each) => each.parentId === area.id)].some(
        (each) => `${path}/`.startsWith(`${routes.cloudArea(workspace.id, each.id)}/`),
      );
      if (on)
        void navigate(
          area.parentId
            ? routes.cloudAreaStart(workspace.id, area.parentId)
            : routes.cloudAreas(workspace.id),
        );
    },
    [archiveNow, failed, home, navigate, workspace.id],
  );
  const client = useQueryClient();
  // Brought back elsewhere: a list fetched (not patched here) after it was deleted has
  // it again.
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual)
          return;
        const [root, id, kind] = event.query.queryKey as readonly unknown[];
        if (root !== 'cloud' || id !== workspace.id || kind !== 'nodes') return;
        const listing = event.query.state.data as CloudListing | undefined;
        const fetched = event.query.state.dataUpdatedAt;
        const back = (listing?.nodes ?? []).filter((node) => !node.deleted).map((node) => node.id);
        if (back.length === 0) return;
        const ids = back.filter((each) => {
          const at = goneAt.current.get(each);
          return at !== undefined && at !== null && fetched > at + GONE_SETTLE_MS;
        });
        if (ids.length > 0) keepGone(without(goneAt.current, ids));
      }),
    [client, keepGone, workspace.id],
  );
  const computerChanged = useComputerChanged(workspace.id);
  const onComputer = useOnThisComputer(workspace.id);

  const openFile = useCallback(
    (nodeId: string, replace = false) =>
      setSearchParams(
        (params) => {
          const next = new URLSearchParams(params);
          // One panel beside the page: a to-do's or an event's makes way.
          for (const each of SIDE_PANEL_PARAMS) next.delete(each);
          next.set(CLOUD_FILE_PARAM, nodeId);
          return next;
        },
        { replace },
      ),
    [setSearchParams],
  );
  // No message for a file on its way: the file itself shows it (`Fetching`).
  const [fetching, setFetching] = useState<ReadonlyMap<string, FetchState>>(new Map());
  const markFetch = useCallback((id: string, state: FetchState | null) => {
    const set = (to: FetchState | null) =>
      setFetching((now) => {
        const next = new Map(now);
        if (to) next.set(id, to);
        else next.delete(id);
        return next;
      });
    set(state);
    // Arrived: the tick stays a moment.
    if (state === 'done') setTimeout(() => set(null), 1100);
  }, []);
  const open = useCallback(
    (node: CloudNode) => {
      if (node.kind === 'folder') {
        takeOut(node.id);
        void navigate(routes.cloudFolder(workspace.id, node.id));
        return;
      }
      if (fetching.has(node.id)) return;
      if (appFor(node) === 'page') {
        // A page: read (and written) in Cloud itself.
        void navigate(routes.cloudPage(workspace.id, node.id));
      } else {
        // Everything else belongs to an app on the computer: the browser hands the file over.
        // From there on the download is the browser's (its own bar tells how far it is): the
        // file shows that it left.
        const viaBrowser = () => {
          saveFrom(cloudPaths.content(node.id, node.versionId, true));
          setTimeout(() => markFetch(node.id, 'done'), 1200);
        };
        markFetch(node.id, 'loading');
        const bridge = cloudBridge();
        if (!bridge) return viaBrowser();
        // Cloud's app: the file opens where it lies in the Finder, what is saved there comes back.
        void bridge
          .open(workspace.id, node.id)
          .catch(() => false)
          .then((opened) => {
            if (!opened) return viaBrowser();
            markFetch(node.id, 'done');
            computerChanged();
          });
      }
    },
    [computerChanged, markFetch, fetching, navigate, workspace.id],
  );

  // Why „Öffnen“ has nowhere to open the file: none of the apps opens it, and the browser cannot hand
  // it to the computer's own app (Cloud's app can). `null`: it opens.
  const cannotOpen = useCallback((node: CloudNode) => {
    if (node.kind !== 'file' || cloudBridge()) return null;
    if (appFor(node)) return null;
    const extension = cloudExtension(node.name);
    return extension
      ? t('{{productName}} kann .{{extension}}-Dateien nicht öffnen', {
          productName: PRODUCT_NAME,
          extension,
        })
      : t('{{productName}} kann diese Datei nicht öffnen', { productName: PRODUCT_NAME });
  }, []);

  /**
   * „Wiederherstellen“ or „Endgültig löschen“ of files: in the „Papierkorb“ what the server refused
   * stays in the list with its reason beside its name – one that failed as a whole, each it asked
   * for –, what went leaves it. Elsewhere a refusal is a toast.
   */
  const settle = useCallback(
    (
      nodes: readonly CloudNode[],
      files: (ids: string[]) => Promise<{ skipped: CloudBatchResult['skipped'] }>,
      done: string,
    ) => {
      const ids = nodes.map((node) => node.id);
      // Acted on again: what was said about it before goes.
      setRefused((now) => without(now, ids));
      void files(ids)
        .then(
          (filed) => filed.skipped.map((each): [string, string] => [each.id, said(each.reason)]),
          (error: unknown) => ids.map((id): [string, string] => [id, reasonOf(error)]),
        )
        .then((left) => {
          const [first] = left;
          // In the „Papierkorb“ no word at all (the user): what went left the list, what stayed
          // says why beside its name.
          if (trashShown.current) return setRefused((now) => new Map([...now, ...left]));
          if (!first) return;
          const went = nodes.filter((each) => !left.some(([id]) => id === each.id));
          const reasons = left.map(([, reason]) => ({ reason }));
          if (went.length === 0) return showToast(first[1], 'danger');
          showToast(withSkipped(named(went, done), reasons), 'danger');
        });
    },
    [],
  );

  const restore = useCallback(
    (nodes: readonly CloudNode[]) => {
      const ids = nodes.map((node) => node.id);
      keepGone(without(goneAt.current, ids));
      dissolve(ids, () => settle(nodes, restoreNodes.mutateAsync, t('wiederhergestellt')));
    },
    [keepGone, settle, restoreNodes.mutateAsync],
  );

  const trashNow = useCallback(
    (asked: readonly CloudNode[]) => {
      // Not those already going (⌫ twice): the second time the server would refuse them.
      const nodes = asked.filter((node) => goneAt.current.get(node.id) !== null);
      if (nodes.length === 0) return;
      const ids = nodes.map((node) => node.id);
      // Gone at once: their details close and are not asked for again.
      keepGone(new Map([...goneAt.current, ...ids.map((id) => [id, null] as const)]));
      // Not `mutate` with its callbacks: of two deletes at once only the last one's come – the first
      // was refused without a word.
      const remove = () =>
        void mutateTrash(ids).then(
          (result) => {
            const [skipped] = result.skipped;
            const at = Date.now();
            const left = without(
              goneAt.current,
              result.skipped.map((each) => each.id),
            );
            keepGone(new Map([...left].map(([id, when]) => [id, ids.includes(id) ? at : when])));
            // Gone from the list, no word about it – only about what stayed.
            if (!skipped) return;
            if (result.nodes.length === 0) return showToast(said(skipped.reason), 'danger');
            const names = result.nodes.map((node) => ({ name: askedName(node, extensions) }));
            showToast(withSkipped(named(names, t('gelöscht')), result.skipped), 'danger');
          },
          (error: Error) => {
            keepGone(without(goneAt.current, ids));
            failed(error);
          },
        );
      // Seen going, then the list lets go of them.
      dissolve(ids, remove);
    },
    [extensions, failed, keepGone, mutateTrash],
  );

  const trash = useCallback(
    (nodes: readonly CloudNode[], onTrashed?: () => void) => {
      trashNow(nodes);
      onTrashed?.();
    },
    [trashNow],
  );

  const moveInto = useCallback(
    (nodes: readonly Pick<CloudNode, 'id'>[], destination: Destination) => {
      const ids = nodes.map((node) => node.id);
      const move = async () => {
        // The dialog it was said in is gone by now – another one opened meanwhile stays.
        setDialog((now) => (now?.kind === 'place' && now.leaving ? null : now));
        const result = await moveNow({
          ids,
          parentId: destination.parentId,
          areaId: destination.areaId,
        });
        // Seen gone from the list: no word about it – only about what stayed where it was.
        saySkipped(
          result.nodes,
          t('nach „{{name}}“ verschoben', { name: destination.name }),
          result.skipped,
        );
      };
      // Seen going, then the list lets go of them.
      dissolve(leavingLists(client, workspace.id, ids), () => void move().catch(failed));
    },
    [client, failed, moveNow, workspace.id],
  );

  const takeFrom = useCallback(
    (carried: string, destination: Destination) => {
      const from = carriedNodes(carried);
      if (!from) return;
      if (from.workspaceId !== workspace.id) {
        return showToast(t('Verschieben geht nur innerhalb eines Workspace.'), 'danger');
      }
      moveInto(
        from.ids.map((id) => ({ id })),
        destination,
      );
    },
    [moveInto, workspace.id],
  );
  const sentAway = useCallback(() => {
    setTimeout(() => void client.invalidateQueries({ queryKey: cloudKeys.all(workspace.id) }), 700);
  }, [client, workspace.id]);
  // The app's tab bar: files dropped onto this page's tab go where the page is.
  const droppedOnTab = useEffectEvent((event: Event) => {
    // A page without a place of its own („Papierkorb“, a folder one may only look at, one still
    // loading) takes nothing – never silently into one's own files, out of everyone's sight.
    if (!place) return showToast(t('Hier lässt sich nichts ablegen.'), 'danger');
    takeFrom(String((event as CustomEvent<unknown>).detail), place);
  });
  useEffect(() => {
    window.addEventListener(TAB_DROP_EVENT, droppedOnTab);
    return () => window.removeEventListener(TAB_DROP_EVENT, droppedOnTab);
  }, []);
  // A file from the desktop over a place that takes none („Papierkorb“, „Geteilt“, a folder one may
  // only look at, the side bar): left to the browser it would open the file and the app is gone.
  // Whoever takes it has said so already (`preventDefault`) by the time it arrives here.
  useEffect(() => {
    const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const over = (event: DragEvent) => {
      if (event.defaultPrevented || !carriesFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    };
    const dropped = (event: DragEvent) => {
      if (carriesFiles(event)) event.preventDefault();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', dropped);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', dropped);
    };
  }, []);

  const download = useCallback(
    (nodes: readonly CloudNode[]) => {
      const [first] = nodes;
      if (!first) return;
      if (nodes.length === 1 && first.kind === 'file') {
        saveFrom(cloudPaths.content(first.id, first.versionId, true));
      } else {
        saveFrom(
          cloudPaths.archive(
            workspace.id,
            nodes.map((node) => node.id),
          ),
        );
      }
    },
    [workspace.id],
  );

  const upload = useCallback(
    (files: readonly PickedFile[], target: CloudTarget) => {
      if (files.length === 0) return;
      const max = home?.maxFileBytes;
      const fits = max ? files.filter((each) => each.file.size <= max) : [...files];
      if (fits.length < files.length) {
        const count = files.length - fits.length;
        showToast(
          count === 1
            ? t('Eine Datei ist zu groß für diesen Server.')
            : t('{{number}} Dateien sind zu groß für diesen Server.', { number: count }),
          'danger',
        );
      }
      const { name: _name, ...where } = target;
      addUploads(fits, where);
    },
    [home?.maxFileBytes, addUploads],
  );
  const createFolderNow = createFolder.mutate;
  const newFolder = useCallback(
    (target: CloudTarget) =>
      createFolderNow(
        {
          name: t('Neuer Ordner'),
          numbered: true,
          parentId: target.parentId,
          areaId: target.areaId,
        },
        {
          // The lists have asked again by now: the folder stands in them.
          onSuccess: (folder) => {
            const here =
              place &&
              (place.parentId ?? '') === (target.parentId ?? '') &&
              (place.areaId ?? '') === (target.areaId ?? '');
            if (here) setRenaming({ id: folder.id, where: 'list', fresh: true });
          },
          onError: failed,
        },
      ),
    [createFolderNow, failed, place],
  );
  const pickAndUpload = useCallback(
    (target: CloudTarget, folder = false) =>
      void pickFromDisk(folder).then((files) => upload(files, target)),
    [upload],
  );

  // The way to the computer: in Cloud's app „Im Finder zeigen“ (every file and folder lies there),
  // in the browser „Herunterladen“; `null` for several in the app.
  const toComputer = useCallback(
    (nodes: readonly CloudNode[]): MenuAction | null => {
      const [first] = nodes;
      if (!first) return null;
      const bridge = cloudBridge();
      // Cloud's app on the Mac: everything lies in the Finder already – shown there, never
      // fetched again. Elsewhere the app has no drive (it says `false` to every reveal): the
      // download, as in the browser.
      if (bridge?.reveal && isApplePlatform()) {
        if (nodes.length > 1) return null;
        return {
          label: t('Im Finder zeigen'),
          icon: <FolderOpenIcon />,
          onSelect: () =>
            void bridge.reveal?.(workspace.id, first.id).then((shown) => {
              if (!shown) showToast(t('Auf diesem Computer nicht zu finden'), 'danger');
            }),
        };
      }
      return {
        label: t('Herunterladen'),
        icon: <DownloadSimpleIcon />,
        onSelect: () => download(nodes),
      };
    },
    [download, workspace.id],
  );

  const actionsFor = useCallback(
    (nodes: readonly CloudNode[]): MenuAction[] => {
      const [first] = nodes;
      if (!first) return [];
      const many = nodes.length > 1;
      const editable = nodes.every((node) => cloudAccessAtLeast(node.access, 'edit'));
      if (first.deleted) {
        return [
          {
            label: t('Wiederherstellen'),
            icon: <ClockCounterClockwiseIcon />,
            onSelect: () => restore(nodes),
          },
          {
            label: t('Endgültig löschen'),
            icon: <TrashIcon />,
            tone: 'danger',
            onSelect: () => setDialog({ kind: 'purge', nodes: [...nodes] }),
          },
        ];
      }
      const actions: MenuAction[] = [];
      if (!many) {
        const why = cannotOpen(first);
        actions.push({
          label: t('Öffnen'),
          icon: first.kind === 'folder' ? <FolderOpenIcon /> : <ArrowSquareOutIcon />,
          onSelect: () => open(first),
          ...(why && { disabled: true, title: why }),
        });
        actions.push({
          label: t('Info'),
          icon: <InfoIcon />,
          onSelect: () => openFile(first.id),
        });
      }
      const way = toComputer(nodes);
      if (way) actions.push(way);
      // Files (no folder) go on a new mail – fetched with one's own access as it opens.
      if (hasMailbox && nodes.every((node) => node.kind === 'file')) {
        actions.push({
          label: t('Per Mail senden'),
          icon: <EnvelopeSimpleIcon />,
          onSelect: () => {
            handToNewMail(
              nodes.map((node) =>
                fetch(`${API_PREFIX}${cloudPaths.content(node.id, node.versionId)}`, {
                  credentials: 'include',
                })
                  .then((response) => {
                    if (!response.ok)
                      throw new Error(t('„{{name}}“ nicht angehängt', { name: node.name }));
                    return response.blob();
                  })
                  .then((blob) => new File([blob], node.name, { type: blob.type })),
              ),
            );
            void navigate(`${routes.cloudMail(workspace.id)}/${NEW_MAIL}`);
          },
        });
      }
      // A file whose content is on this computer can leave it again: it stays in the files.
      const here =
        !many && first.kind === 'file' && onComputer.has(first.id) ? cloudBridge() : null;
      if (here) {
        if (here.free) {
          actions.push({
            label: t('Speicherplatz freigeben'),
            icon: <CloudIcon />,
            onSelect: () =>
              void here.free?.(workspace.id, first.id).then((freed) => {
                if (!freed)
                  showToast(
                    t('Die Datei wird gerade verwendet und bleibt auf dem Computer'),
                    'danger',
                  );
                computerChanged();
              }),
          });
        }
      }
      // Files and folders, not an app's (a note): „Favoriten“ is a list of „Dateien“.
      if (nodes.every((node) => !node.app)) {
        const starred = nodes.every((node) => node.starred);
        actions.push({
          label: starred ? t('Aus Favoriten entfernen') : t('Zu Favoriten'),
          icon: <StarIcon />,
          onSelect: () => {
            for (const node of nodes)
              if (!!node.starred === starred)
                void starNow({ id: node.id, starred: !starred }).catch(failed);
          },
        });
      }
      if (!many) {
        // Only where the instance has sharing by hand: else role and area say who sees what.
        if (editable && home?.sharing) {
          actions.push({
            label: t('Teilen …'),
            icon: <ExportIcon />,
            onSelect: () => setDialog({ kind: 'share', node: first }),
          });
        }
        // „Anpinnen“ / „Lösen“ – a pinned folder is a link in the side bar.
        if (first.kind === 'folder') {
          actions.push({
            label: first.pinned ? t('Lösen') : t('Anpinnen'),
            icon: <PushPinIcon />,
            onSelect: () => pinNow({ id: first.id, pinned: !first.pinned }, { onError: failed }),
          });
        }
      }
      if (editable) {
        if (!many) {
          actions.push({
            label: t('Umbenennen'),
            icon: <PencilSimpleIcon />,
            onSelect: () => rename(first),
          });
          if (first.kind === 'folder') {
            actions.push({
              label: t('Farbe …'),
              icon: <PaletteIcon />,
              onSelect: () => setDialog({ kind: 'color', node: first }),
            });
          }
        }
        actions.push({
          label: t('Verschieben …'),
          icon: <FolderIcon />,
          onSelect: () => setDialog({ kind: 'place', nodes: [...nodes], copy: false }),
        });
      }
      // A copy needs a place to put it: who only looks has none.
      if (home?.ownFiles !== false) {
        actions.push({
          label: t('Kopieren nach …'),
          icon: <CopyIcon />,
          onSelect: () => setDialog({ kind: 'place', nodes: [...nodes], copy: true }),
        });
      }
      // A presentation stands in „Bibliothek“ › „Folien“ too, for everyone who sees it.
      if (
        editable &&
        nodes.every((node) => node.kind === 'file' && !node.app && canBeSlideTemplate(node.name))
      ) {
        const templates = nodes.every((node) => node.template);
        actions.push({
          label: templates ? t('Aus Vorlagen entfernen') : t('Als Vorlage verwenden'),
          icon: <PresentationIcon />,
          onSelect: () => {
            for (const node of nodes)
              if (!!node.template === templates)
                void templateNow({ id: node.id, template: !templates }).catch(failed);
          },
        });
      }
      // The presentations and text documents of `PDF_ABLE`: each as a PDF of its own beside it –
      // while it is made a line in the uploads, which opens it.
      if (editable && nodes.every((node) => node.kind === 'file' && pdfAble(node))) {
        actions.push({
          label: t('Als PDF ablegen'),
          icon: <FileTextIcon />,
          onSelect: () => void makePdfs(nodes),
        });
      }
      if (editable) {
        actions.push({
          label: t('Löschen'),
          icon: <TrashIcon />,
          tone: 'danger',
          onSelect: () => trash(nodes),
        });
      }
      return actions;
    },
    [
      makePdfs,
      toComputer,
      hasMailbox,
      navigate,
      cannotOpen,
      computerChanged,
      failed,
      home?.ownFiles,
      home?.sharing,
      onComputer,
      open,
      openFile,
      pinNow,
      starNow,
      templateNow,
      rename,
      restore,
      trash,
      workspace.id,
    ],
  );

  const ui = useMemo<CloudUi>(
    () => ({
      workspace,
      userId: user.id,
      home,
      notify: showToast,
      ownFiles,
      setPlace,
      barRow,
      setBarRow,
      dragged,
      setDragged,
      open,
      fetching,
      openFile,
      actionsFor,
      share: (node) => setDialog({ kind: 'share', node }),
      rename,
      renaming,
      endRename: (node, name) => {
        setRenaming(null);
        if (node && name) renameNow({ id: node.id, name }, { onError: failed });
      },
      moveInto,
      takeFrom,
      sentAway,
      trash,
      gone,
      restore,
      purge: (nodes) => setDialog({ kind: 'purge', nodes: [...nodes] }),
      refused,
      showRefused,
      emptyTrash: () => setDialog({ kind: 'emptyTrash' }),
      download,
      newFolder,
      upload,
      pickAndUpload,
      newArea,
      areaDraft,
      endAreaDraft,
      renameArea: (area) => {
        setAreaDraft(null);
        setAreaTab(areaTabOf(area));
        setAreaNaming(area.id);
      },
      areaNaming,
      endAreaNaming,
      editArea: (area) => setDialog({ kind: 'area', area }),
      areaPeople: (area) => setDialog({ kind: 'areaPeople', area }),
      archiveArea,
      deleteArea: (area) => setDialog({ kind: 'deleteArea', area }),
      areaTab,
      setAreaTab,
    }),
    [
      workspace,
      user.id,
      home,
      barRow,
      dragged,
      setDragged,
      open,
      fetching,
      openFile,
      actionsFor,
      rename,
      renaming,
      renameNow,
      failed,
      moveInto,
      takeFrom,
      sentAway,
      trash,
      gone,
      restore,
      refused,
      showRefused,
      download,
      newFolder,
      upload,
      pickAndUpload,
      newArea,
      areaDraft,
      endAreaDraft,
      areaNaming,
      endAreaNaming,
      archiveArea,
      areaTab,
    ],
  );

  return (
    <CloudContext value={ui}>
      {children}

      {dialog?.kind === 'place' && (
        <DestinationDialog
          workspaceId={workspace.id}
          nodes={dialog.nodes}
          verb={dialog.copy ? 'kopieren' : 'verschieben'}
          pending={copyNodes.isPending}
          onClose={close}
          open={!dialog.leaving}
          onPick={(destination) => {
            if (!dialog.copy) {
              setDialog({ ...dialog, leaving: true });
              return moveInto(dialog.nodes, destination);
            }
            copyNodes.mutate(
              {
                ids: dialog.nodes.map((node) => node.id),
                parentId: destination.parentId,
                areaId: destination.areaId,
              },
              {
                onSuccess: (result) => {
                  const left = new Set(result.skipped.map((each) => each.id));
                  const copied = dialog.nodes.filter((node) => !left.has(node.id));
                  saySkipped(
                    copied,
                    t('nach „{{name}}“ kopiert', { name: destination.name }),
                    result.skipped,
                  );
                  close();
                },
                onError: failed,
              },
            );
          }}
        />
      )}
      {dialog?.kind === 'share' && (
        <ShareDialog
          workspaceId={workspace.id}
          node={dialog.node}
          userId={user.id}
          onClose={close}
        />
      )}
      {dialog?.kind === 'purge' && (
        <ConfirmDialog
          onClose={close}
          title={t('{{named}} löschen?', { named: named(dialog.nodes, t('endgültig')) })}
          description={t('Das lässt sich nicht rückgängig machen, auch alle Versionen gehen.')}
          confirmLabel={t('Endgültig löschen')}
          confirmIcon={TrashIcon}
          onConfirm={() => {
            // Gone without waiting, as every delete here: what the server refuses comes back with
            // its reason beside its name (`settle`).
            close();
            dissolve(
              dialog.nodes.map((node) => node.id),
              () => settle(dialog.nodes, purgeNodes.mutateAsync, t('endgültig gelöscht')),
            );
          }}
        />
      )}
      {dialog?.kind === 'emptyTrash' && (
        <ConfirmDialog
          onClose={close}
          title={t('Alles endgültig löschen?')}
          description={t(
            'Alle Dateien und Ordner im Papierkorb, die du endgültig löschen darfst, gehen für immer, mit allen Versionen.',
          )}
          confirmLabel={t('Endgültig löschen')}
          confirmIcon={TrashIcon}
          pending={emptyTrashNow.isPending}
          error={emptyTrashNow.error?.message}
          onConfirm={() => {
            // Acted on all of it: what was refused before is not said any more.
            setRefused(new Map());
            emptyTrashNow.mutate(undefined, {
              onSuccess: ({ purged, skipped }) => {
                close();
                // In the „Papierkorb“ as „Endgültig löschen“: what stayed says why beside its name.
                if (trashShown.current)
                  return setRefused(new Map(skipped.map((each) => [each.id, said(each.reason)])));
                const [first] = skipped;
                if (first && purged === 0) showToast(said(first.reason), 'danger');
                else if (first)
                  showToast(withSkipped(t('Alles endgültig gelöscht'), skipped), 'danger');
              },
            });
          }}
        />
      )}
      {dialog?.kind === 'color' && (
        <FolderColorDialog
          node={dialog.node}
          onClose={close}
          onPick={(color) => {
            close();
            colorNode.mutate({ id: dialog.node.id, color }, { onError: failed });
          }}
        />
      )}
      {dialog?.kind === 'area' && (
        <AreaDialog workspaceId={workspace.id} area={dialog.area} onClose={close} />
      )}
      {dialog?.kind === 'areaPeople' && (
        <AreaPeopleDialog workspaceId={workspace.id} area={dialog.area} onClose={close} />
      )}
      {dialog?.kind === 'deleteArea' && (
        <ConfirmDialog
          onClose={close}
          title={t('Bereich „{{name}}“ löschen?', { name: dialog.area.name })}
          description={
            dialog.area.fileCount > 0
              ? t(
                  'Mit dem Bereich {{value}} darin endgültig. Gib zum Bestätigen seinen Namen ein.',
                  {
                    value:
                      dialog.area.fileCount === 1
                        ? t('geht die eine Datei')
                        : t('gehen alle {{fileCount}} Dateien', {
                            fileCount: dialog.area.fileCount,
                          }),
                  },
                )
              : areasUnder
                ? t('Unter dem Bereich liegen noch Bereiche.')
                : t('In diesem Bereich liegt nichts.')
          }
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          pending={deleteAreaNow.isPending}
          error={
            areasUnder
              ? t('Lösche zuerst die Unterbereiche dieses Bereichs.')
              : deleteAreaNow.error?.message
          }
          confirmDisabled={
            areasUnder || (dialog.area.fileCount > 0 && confirmName.trim() !== dialog.area.name)
          }
          onConfirm={() =>
            deleteAreaNow.mutate(dialog.area.id, {
              onSuccess: () => {
                close();
                // Only when one was on it (its Startseite or a view of it): to the area above it,
                // else to the start.
                const at = routes.cloudArea(workspace.id, dialog.area.id);
                const path = window.location.pathname;
                if (path === at || path.startsWith(`${at}/`)) {
                  void navigate(
                    dialog.area.parentId
                      ? routes.cloudAreaStart(workspace.id, dialog.area.parentId)
                      : routes.cloud(workspace.id),
                  );
                }
              },
            })
          }
        >
          {dialog.area.fileCount > 0 && (
            <Input
              aria-label={t('Name des Bereichs')}
              placeholder={dialog.area.name}
              autoFocus
              autoComplete="off"
              value={confirmName}
              onChange={(event) => setConfirmName(event.target.value)}
            />
          )}
        </ConfirmDialog>
      )}

      <UploadTray uploads={uploads} onOpen={openFile} />
    </CloudContext>
  );
}
