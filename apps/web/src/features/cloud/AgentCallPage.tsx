import { useParams } from 'react-router';
import { useCallRecord, useCloudAgent } from '@/lib/api';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/hooks/use-media-query';
import { CallMeta, CallRecordView } from './components/CallRecord';
import { callWhen } from './lib/calls';
import { CloudPage } from './components/CloudPage';
import { LoadFailed } from './components/Empty';
import { useCloud } from './hooks/useCloud';
import { Skeleton } from '@/components/ui/skeleton';
import { PhoneIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** A call with an agent, over: what was said like a chat, and the notes after it beside. */
export function Component() {
  const { agentId = '', callId = '' } = useParams();
  const ui = useCloud();
  const record = useCallRecord(callId);
  const agent = useCloudAgent(ui.workspace.id, agentId).data;
  const stacked = useMediaQuery('(max-width: 1023px)');
  const call = record.data;
  return (
    <CloudPage
      docTitle={
        call ? t('Anruf vom {{callWhen}}', { callWhen: callWhen(call.startedAt) }) : t('Anruf')
      }
      title={record.isPending ? ' ' : t('Anruf')}
      lead={<PhoneIcon className="shrink-0 text-muted-foreground" />}
      crumbs={[
        { label: t('Agenten'), to: routes.cloudAgents(ui.workspace.id) },
        { label: agent?.title ?? t('Agent'), to: routes.cloudAgent(ui.workspace.id, agentId) },
        { label: t('Anruf') },
      ]}
      subtitle={call ? <CallMeta record={call} /> : null}
      nodes={[]}
      fill={!stacked}
    >
      {() =>
        record.isPending ? (
          <Skeleton aria-hidden className="min-h-0 flex-1" />
        ) : !call ? (
          <LoadFailed
            message={record.error?.message ?? t('Diesen Anruf gibt es nicht.')}
            onRetry={() => void record.refetch()}
          />
        ) : (
          <CallRecordView
            record={call}
            workspaceId={ui.workspace.id}
            agentId={agentId}
            agentHref={(id) => routes.cloudAgent(ui.workspace.id, id)}
            fill={!stacked}
          />
        )
      }
    </CloudPage>
  );
}
