import { SortAscendingIcon, SortDescendingIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/choice-group';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useStoredChoice } from '@/features/cloud';
import { t } from '@/lib/i18n';

/**
 * Only its date sorts the list – newest first, turned the oldest first (by sender or subject is what
 * the search is for). Pinned ones stay on top.
 */
const MAIL_TURNS = ['as-is', 'reversed'] as const;
type MailTurn = (typeof MAIL_TURNS)[number];
const TURN_NAMES: Record<MailTurn, string> = {
  'as-is': t('Neueste zuerst'),
  reversed: t('Älteste zuerst'),
};

/** Which way the list runs, kept in this browser: „Datum“ over it turns it, on a phone `MailSortMenu`. */
export function useMailTurn() {
  return useStoredChoice<MailTurn>('slider.mail.sort-turn', MAIL_TURNS, 'as-is');
}

/** A phone's button for it, beside the filter: no column names stand over its list (the user, 2026-12-23). */
export function MailSortMenu() {
  const [turn, setTurn] = useMailTurn();
  return (
    <DropdownMenuTrigger>
      <Button variant="ghost" size="icon" aria-label={t('Sortieren')} title={t('Sortieren')}>
        {turn === 'reversed' ? <SortAscendingIcon /> : <SortDescendingIcon />}
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        <ChoiceGroup
          label={t('Sortieren nach')}
          options={MAIL_TURNS.map((each) => ({ key: each, label: TURN_NAMES[each] }))}
          current={turn}
          onPick={(key) => {
            const next = MAIL_TURNS.find((each) => each === key);
            if (next) setTurn(next);
          }}
        />
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
