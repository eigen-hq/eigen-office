import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { DEFAULT_DECK_KIND, type Workspace } from '@slider/shared';
import { appHome, appTitle, useCurrentApp } from '@/lib/apps';
import { routes } from '@/lib/routes';
import { AppHeader } from '@/shell/AppHeader';
import { rememberWorkspace, WorkspaceMark } from '@/features/workspaces';
import { clearCreationDraft, loadCreationDraft, saveCreationDraft } from '@/features/viewer';
import { useCreateDeckWithAi, useSliderTemplates, useWorkspaceMasters } from '@/lib/api';
import { PageHeader } from '@/ui';
import { MasterChoice } from './BlankDeckCard';
import { CreateDeckCard } from './CreateDeckCard';
import { pagesOf } from '../lib/deck-pages';

/**
 * „Neue Präsentation“ for one workspace: what the AI should build (or blank), on the template
 * picked below – the workspace's own, then the ones Slider brings along. A file from the computer
 * is dropped on the presentations (or „Öffnen …“ there). Every way ends on the deck.
 */
export function NewReview({ workspace }: { workspace: Workspace }) {
  const navigate = useNavigate();
  // Made from a folder or an area in Cloud, it lies there – else in one's own files.
  const [params] = useSearchParams();
  const folderId = params.get('ordner');
  const areaId = params.get('bereich');
  const place = folderId ? { parentId: folderId } : areaId ? { areaId } : undefined;
  // Back where it was opened: the folder or area of Cloud's „Neu“, else the app one came from.
  const app = useCurrentApp();
  const back = folderId
    ? { to: routes.cloudFolder(workspace.id, folderId), label: 'Zurück zum Ordner' }
    : areaId
      ? { to: routes.cloudArea(workspace.id, areaId), label: 'Zurück zum Bereich' }
      : appHome(app, workspace.id);

  // What the AI should build, kept in this browser per workspace until a deck is made of it.
  const draftKey = `new.${workspace.id}`;
  const [draft, setDraft] = useState(() => loadCreationDraft(draftKey));
  useEffect(() => saveCreationDraft(draftKey, draft), [draftKey, draft]);
  const kind = draft.kind ?? DEFAULT_DECK_KIND;
  // „Automatisch“ unless a number is set.
  const byAi = typeof draft.pages !== 'number';
  const pages = typeof draft.pages === 'number' ? draft.pages : pagesOf(kind);
  const create = useCreateDeckWithAi(workspace.id);
  const [pending, setPending] = useState<'ai' | 'blank' | null>(null);
  // The deck on one of the workspace's slide masters – only an ODP design can be built on.
  const masters = useWorkspaceMasters(workspace.id).data?.filter((m) => m.format === 'odp') ?? [];
  const chosenMaster = draft.templateId ?? '';
  const setChosenMaster = (id: string) => setDraft((now) => ({ ...now, templateId: id }));
  // Slider's own, of the usual page shape (what a deck without a template has).
  const sliderTemplates = (useSliderTemplates().data ?? []).filter(
    (template) => Math.abs(template.aspectRatio - 16 / 9) < 0.01,
  );
  // A design removed meanwhile falls back to none.
  const masterId =
    masters.some((m) => m.id === chosenMaster) ||
    sliderTemplates.some((template) => template.id === chosenMaster)
      ? chosenMaster
      : '';
  // The picked template's first three layouts, for the slides on the card.
  const pictures = (
    masters.find((m) => m.id === masterId)?.layouts ??
    sliderTemplates.find((template) => template.id === masterId)?.layouts ??
    []
  )
    .slice(0, 3)
    .map((layout) => layout.thumbnailUrl);
  // The last workspace, for the next visit to /neu.
  useEffect(() => rememberWorkspace(workspace.id), [workspace.id]);

  // The deck opens either way – refused (no AI, too many runs), its prompt on Folie 1 shows
  // what was typed here, to try again or start blank.
  const start = (withAi: boolean) => {
    if (pending) return;
    const templateId = masterId || null;
    setPending(withAi ? 'ai' : 'blank');
    const run = withAi
      ? {
          description: draft.description.trim(),
          files: [],
          kind,
          pages: byAi ? null : pages,
          templateId,
        }
      : null;
    create.mutate(
      { templateId, run, place },
      {
        onSuccess: ({ deck, refused }) => {
          if (refused && run) saveCreationDraft(deck.id, { ...draft, templateId });
          clearCreationDraft(draftKey);
          void navigate(routes.deck(deck.id));
        },
        onSettled: () => setPending(null),
      },
    );
  };

  return (
    <div className="dot-grid flex min-h-full flex-col">
      <title>{appTitle('Neue Präsentation | Slider', app)}</title>
      <AppHeader />

      <main className="flex flex-1 justify-center px-4 pt-2 pb-16">
        <div className="flex w-full flex-col gap-8">
          {/* Like the settings pages: mark and title over the column, no subtitle. The workspace's
              mark, as on its settings: the deck goes there. */}
          <PageHeader
            title="Neue Präsentation"
            leading={<WorkspaceMark name={workspace.name} logoUrl={workspace.logoUrl} size={32} />}
            back={back}
          />
          <div className="flex flex-col gap-3">
            {/* Start new, the featured way in, on the template picked under it. */}
            <div className="flex flex-col gap-8 pb-2">
              <CreateDeckCard
                description={draft.description}
                kind={kind}
                pages={pages}
                byAi={byAi}
                onDescription={(description) => setDraft((now) => ({ ...now, description }))}
                onKind={(next) => setDraft((now) => ({ ...now, kind: next }))}
                onPages={(next) => setDraft((now) => ({ ...now, pages: next }))}
                onByAi={(on) => setDraft((now) => ({ ...now, pages: on ? null : pagesOf(kind) }))}
                onCreate={() => start(true)}
                onBlank={() => start(false)}
                pending={pending}
                error={create.error?.message ?? null}
                pictures={pictures}
              />
              {masters.length + sliderTemplates.length > 0 && (
                <MasterChoice
                  masters={masters}
                  sliderTemplates={sliderTemplates}
                  masterId={masterId}
                  onChange={setChosenMaster}
                />
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
