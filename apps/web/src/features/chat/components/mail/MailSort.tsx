import { SortAscendingIcon, SortDescendingIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useStoredChoice } from '@/features/cloud';

/**
 * Only its date sorts the list – newest first, turned the oldest first (by sender or subject is what
 * the search is for). Pinned ones stay on top.
 */
const MAIL_TURNS = ['as-is', 'reversed'] as const;
type MailTurn = (typeof MAIL_TURNS)[number];
const TURN_NAMES: Record<MailTurn, string> = {
  'as-is': 'Neueste zuerst',
  reversed: 'Älteste zuerst',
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
      <Button variant="ghost" size="icon" aria-label="Sortieren" title="Sortieren">
        {turn === 'reversed' ? <SortAscendingIcon /> : <SortDescendingIcon />}
      </Button>
      <DropdownMenu placement="bottom end" className="w-auto">
        <DropdownMenuGroup
          aria-label="Sortieren nach"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[turn]}
          onSelectionChange={(keys) => {
            const key = keys === 'all' ? undefined : [...keys][0];
            const next = MAIL_TURNS.find((each) => each === key);
            if (next) setTurn(next);
          }}
        >
          {MAIL_TURNS.map((each) => (
            <DropdownMenuItem key={each} id={each} textValue={TURN_NAMES[each]}>
              {TURN_NAMES[each]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
