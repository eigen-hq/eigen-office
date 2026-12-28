import { useState, type ReactNode } from 'react';
import {
  cloudFileType,
  MAX_CLOUD_AGENT_INSTRUCTIONS,
  MAX_CLOUD_AGENT_MEMORY_FILE,
  type CloudAgentDetail,
  type CloudAgentMemory,
} from '@slider/shared';
import { useInstructCloudAgent, useRememberCloudAgent } from '@/lib/api';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { PAGE_ROW_INSET, pageRowClass, pageRowsClass, rowMarkClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';
import { useCloud } from '../hooks/useCloud';
import { AgentDesk, hasDesk } from './AgentDesk';
import { FileIcon } from './FileIcon';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Fold, TabSlide } from '@/components/motion';
import { PanelBody, PanelNote, PanelSection, PanelTabs } from '@/components/panel';
import { TrashIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

const TABS = [
  { value: 'ways', label: t('Arbeitsweise') },
  { value: 'desk', label: t('Schreibtisch') },
] as const;

/** Words one only reads, level with the rows' and as high as a field's round them. */
const READ_WORDS = cn('py-1.5 text-sm whitespace-pre-line text-foreground', PAGE_ROW_INSET);

/**
 * What there is to an agent, under its panel's head: „Arbeitsweise“ – what it is (`children`, rows),
 * how its owner wants it to work, what it keeps in mind – and its desk. Tabs only once something lies
 * there: an empty one is a line at the end.
 */
export function AgentWays({ agent, children }: { agent: CloudAgentDetail; children?: ReactNode }) {
  const ui = useCloud();
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('ways');
  const desk = hasDesk(agent);
  const of = `agent-panel/${agent.id}`;
  return (
    <>
      {desk && <PanelTabs label={t('Zum Agenten')} segments={TABS} value={tab} onChange={setTab} />}
      {desk && tab === 'desk' ? (
        <AgentDesk
          agent={agent}
          workspaceId={ui.workspace.id}
          notify={ui.notify}
          tab={{ of, at: [1] }}
        />
      ) : (
        <TabSlide fill tab={{ of, at: [0] }}>
          <PanelBody>
            {children}
            <AgentInstructions agent={agent} />
            <AgentMemory agent={agent} />
            {!desk && (
              <PanelSection title={t('Schreibtisch')}>
                <PanelNote>
                  {t('Noch leer. Was der Agent anlegt, ändert und findet, steht hier.')}
                </PanelNote>
              </PanelSection>
            )}
          </PanelBody>
        </TabSlide>
      )}
    </>
  );
}

/** „Anweisungen“: typed where they stand, kept on leaving them. Others read them, no empty ones. */
function AgentInstructions({ agent }: { agent: CloudAgentDetail }) {
  const ui = useCloud();
  const instruct = useInstructCloudAgent(ui.workspace.id, agent.id);
  const [text, setText] = useState(agent.instructions);
  // Changed elsewhere (another tab): shown here as well.
  const [shown, setShown] = useState(agent.instructions);
  if (shown !== agent.instructions) {
    setShown(agent.instructions);
    setText(agent.instructions);
  }
  if (!agent.mine && !agent.instructions) return null;
  const keep = () => {
    if (text.trim() === agent.instructions.trim()) return;
    // `mutateAsync`: left with the panel or for the other tab, a refusal is still said.
    instruct.mutateAsync(text.trim()).catch((error: Error) => {
      setText(agent.instructions);
      ui.notify(error.message, 'danger');
    });
  };
  return (
    <PanelSection title={t('Anweisungen')}>
      {agent.mine ? (
        <Textarea
          aria-label={t('Anweisungen')}
          maxLength={MAX_CLOUD_AGENT_INSTRUCTIONS}
          rows={1}
          value={text}
          placeholder={t('Wie er arbeiten soll, etwa „Antworte kurz, in Stichpunkten.“')}
          onChange={(event) => setText(event.target.value)}
          onBlur={keep}
        />
      ) : (
        <p className={READ_WORDS}>{agent.instructions}</p>
      )}
    </PanelSection>
  );
}

const fileName = (path: string) => path.replace(/^\/memories\//, '');

/**
 * „Gedächtnis“: what the agent keeps across its chats (`/memories`), one file a row – opened in
 * place, changed where it stands (kept on leaving the field), deleted after asking. A shared
 * agent's is everyone's who works with it.
 */
function AgentMemory({ agent }: { agent: CloudAgentDetail }) {
  const ui = useCloud();
  const remember = useRememberCloudAgent(ui.workspace.id, agent.id);
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CloudAgentMemory | null>(null);
  const keep = (path: string, content: string) =>
    void remember
      .mutateAsync({ path, content })
      .catch((error: Error) => ui.notify(error.message, 'danger'));
  if (agent.memories.length === 0 && !agent.canWrite) return null;
  return (
    <PanelSection title={t('Gedächtnis')} count={agent.memories.length || undefined}>
      {agent.memories.length === 0 ? (
        <PanelNote>{t('Noch leer.')}</PanelNote>
      ) : (
        <ul className={pageRowsClass}>
          {agent.memories.map((file) => (
            <MemoryFile
              key={file.path}
              file={file}
              open={open === file.path}
              canWrite={agent.canWrite}
              onOpen={(next) => setOpen(next ? file.path : null)}
              onKeep={(content) => keep(file.path, content)}
              onDelete={() => setDeleting(file)}
            />
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDialog
          title={t('„{{fileName}}“ löschen?', { fileName: fileName(deleting.path) })}
          description={t('Der Agent weiß es dann nicht mehr – für alle, die mit ihm arbeiten.')}
          confirmLabel={t('Löschen')}
          confirmIcon={TrashIcon}
          tone="danger"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            setDeleting(null);
            keep(deleting.path, '');
          }}
        />
      )}
    </PanelSection>
  );
}

function MemoryFile({
  file,
  open,
  canWrite,
  onOpen,
  onKeep,
  onDelete,
}: {
  file: CloudAgentMemory;
  open: boolean;
  canWrite: boolean;
  onOpen: (open: boolean) => void;
  onKeep: (content: string) => void;
  onDelete: () => void;
}) {
  const name = fileName(file.path);
  const [text, setText] = useState(file.content);
  const [shown, setShown] = useState(file.content);
  if (shown !== file.content) {
    setShown(file.content);
    setText(file.content);
  }
  return (
    <li className={pageRowsClass}>
      <Collapsible
        isExpanded={open}
        onExpandedChange={onOpen}
        className={cn(pageRowClass, 'flex gap-3 has-data-focus-visible:bg-muted')}
      >
        <CollapsibleTrigger className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-3 text-left text-sm outline-none">
          <span className={rowMarkClass}>
            <FileIcon kind="file" type={cloudFileType(name)} size={20} />
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span title={name} className="truncate text-foreground">
              {name}
            </span>
            {file.updatedBy && (
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {file.updatedBy}
              </span>
            )}
          </span>
          <span
            title={formatDateTime(file.updatedAt)}
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            {formatRelativeTime(file.updatedAt)}
          </span>
        </CollapsibleTrigger>
        {canWrite && (
          <Button
            aria-label={t('„{{name}}“ löschen', { name })}
            title={t('Löschen')}
            size="icon-sm"
            variant="ghost"
            onPress={onDelete}
          >
            <TrashIcon />
          </Button>
        )}
      </Collapsible>
      {/* Its words under its name: past the mark (24px) and the room after it. */}
      <Fold open={open} className="pl-9">
        {canWrite ? (
          <Textarea
            aria-label={name}
            rows={1}
            maxLength={MAX_CLOUD_AGENT_MEMORY_FILE}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => {
              if (text !== file.content && text.trim()) onKeep(text);
              else setText(file.content);
            }}
          />
        ) : (
          <p className={READ_WORDS}>{file.content}</p>
        )}
      </Fold>
    </li>
  );
}
