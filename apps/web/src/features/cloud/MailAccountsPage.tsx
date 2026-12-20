import { useSearchParams } from 'react-router';
import { EnvelopeSimpleIcon, SignatureIcon } from '@phosphor-icons/react';
import {
  MailAccounts,
  MailSignatures,
  NewMailboxButton,
  NewSignatureButton,
  useMailboxCover,
  useMailView,
} from '@/features/sender';
import { SegmentedControl } from '@/components/segmented-control';
import { routes } from '@/lib/routes';
import { CloudPage } from './components/CloudPage';
import { useCloud } from './hooks/useCloud';

/** The tab in its address (`?tab=signaturen`): „Postfächer“ without. */
const TAB_PARAM = 'tab';
type Tab = 'postfaecher' | 'signaturen';

/**
 * Post's „Einstellungen“ (the user, 2026-12-20), as Post looks – its picture over the head, its
 * tabs under it: „Postfächer“ and „Signaturen“, each its rows, one opened in the right half.
 */
export function Component() {
  const ui = useCloud();
  const view = useMailView();
  const cover = useMailboxCover(view);
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get(TAB_PARAM) === 'signaturen' ? 'signaturen' : 'postfaecher';
  // Another tab: what was open in the last one closes.
  const go = (next: Tab) =>
    setParams(next === 'signaturen' ? { [TAB_PARAM]: next } : {}, { replace: true });
  return (
    <CloudPage
      docTitle="Einstellungen"
      title="Einstellungen"
      cover={cover}
      crumbs={[
        { label: 'Post', to: routes.cloudMail(ui.workspace.id) },
        { label: 'Einstellungen' },
      ]}
      actions={tab === 'signaturen' ? <NewSignatureButton /> : <NewMailboxButton />}
      toolbar={
        <SegmentedControl
          label="Einstellungen"
          value={tab}
          onChange={go}
          segments={[
            { value: 'postfaecher', label: 'Postfächer', icon: EnvelopeSimpleIcon },
            { value: 'signaturen', label: 'Signaturen', icon: SignatureIcon },
          ]}
        />
      }
      nodes={[]}
      // The list and the open one scroll in themselves, as Post's.
      fill
    >
      {() => (tab === 'signaturen' ? <MailSignatures /> : <MailAccounts />)}
    </CloudPage>
  );
}
