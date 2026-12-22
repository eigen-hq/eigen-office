import { CaretDownIcon, SquaresFourIcon } from '@phosphor-icons/react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { useNavigate, useSearchParams } from 'react-router';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SQUARE_AVATAR } from '@/lib/avatar-shape';
import { useCloud } from '../hooks/useCloud';
import {
  ALL_SCOPE,
  DEFAULT_SCOPE,
  OWN_SCOPE,
  SCOPE_PARAM,
  WORKSPACE_SCOPE,
  type ScopeTab,
} from '../lib/scopes';
import { AreaMark } from './AreaMark';
import { MeAvatar } from './todos/TodoList';

/** A place with its avatar, as the side bar's „Gemeinschaft“ shows it; one's own, one's face. */
export function PlaceMark({ scope }: { scope: string }) {
  const ui = useCloud();
  if (scope === OWN_SCOPE) return <MeAvatar />;
  if (scope === ALL_SCOPE)
    return (
      <Avatar size="sm" aria-hidden className={SQUARE_AVATAR}>
        <AvatarFallback>
          <SquaresFourIcon />
        </AvatarFallback>
      </Avatar>
    );
  const area = ui.home?.areas.find((each) =>
    scope === WORKSPACE_SCOPE ? each.root : each.id === scope,
  );
  return area ? <AreaMark area={area} size="md" /> : null;
}

/** A word of the title that opens its choice: the words as they stand, shadcn's focus ring. */
export const TITLE_TRIGGER =
  'flex min-w-0 cursor-pointer items-baseline gap-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50';

/**
 * An overview's title as „Aufgaben“'s (`TodoTitle`, the user, 2026-12-21): only the place open –
 * a click lists the others. What else the address says stays through a switch – or, with `home`,
 * the overview's address: the note open beside its list is the last place's.
 */
export function PlaceTitle({
  tabs,
  current,
  home,
}: {
  tabs: readonly ScopeTab[];
  current: string;
  home?: string;
}) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const open = tabs.find((each) => each.key === current) ?? tabs[0];
  const pick = (key: string) => {
    const next = new URLSearchParams(home ? undefined : params);
    if (key === DEFAULT_SCOPE) next.delete(SCOPE_PARAM);
    else next.set(SCOPE_PARAM, key);
    if (home) void navigate({ pathname: home, search: next.toString() });
    else setParams(next);
  };
  return (
    <DropdownMenuTrigger>
      <ButtonPrimitive aria-label={`Bereich: ${open?.label ?? ''}`} className={TITLE_TRIGGER}>
        <span className="truncate">{open?.label}</span>
        <CaretDownIcon className="size-4 shrink-0 self-center" />
      </ButtonPrimitive>
      <DropdownMenu className="w-max">
        <DropdownMenuGroup
          aria-label="Bereiche"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[current]}
          onSelectionChange={(keys) => {
            const key = keys === 'all' ? undefined : [...keys][0];
            if (key !== undefined) pick(String(key));
          }}
        >
          {tabs.map((each) => (
            <DropdownMenuItem key={each.key} id={each.key} textValue={each.label}>
              <PlaceMark scope={each.key} />
              <span title={each.hint}>{each.label}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
