import { useNavigate } from 'react-router';
import {
  ArrowSquareOutIcon,
  CardsIcon,
  LinkSimpleIcon,
  RectangleIcon,
  SquareIcon,
} from '@phosphor-icons/react';
import type { MenuAction } from '@/components/action-menu';
import { setPageLook, type PageLook } from '../lib/page-look';
import { usePageMayEdit, usePageNode } from './useBlockPick';

const LOOKS = [
  { look: 'link', label: 'Link', icon: <LinkSimpleIcon /> },
  { look: 'small', label: 'Kleines Widget', icon: <SquareIcon /> },
  { look: 'wide', label: 'Breites Widget', icon: <RectangleIcon /> },
  { look: 'large', label: 'Großes Widget', icon: <CardsIcon /> },
] as const satisfies readonly { look: PageLook; label: string; icon: React.ReactNode }[];

/**
 * The menu of a page named on this one: „Öffnen“, and for who may change this page how it is shown
 * – also with „Ansehen“ in hand (the user, 2026-12-25).
 */
export function usePageLooks(look: PageLook, href: string): MenuAction[] {
  const navigate = useNavigate();
  const mayEdit = usePageMayEdit();
  const { editor, getPos } = usePageNode();
  const show = (next: PageLook) => {
    const pos = getPos();
    const tr = typeof pos === 'number' ? setPageLook(editor.state, pos, next) : null;
    if (tr) editor.view.dispatch(tr);
  };
  return [
    { label: 'Öffnen', icon: <ArrowSquareOutIcon />, onSelect: () => void navigate(href) },
    ...(mayEdit
      ? LOOKS.map((each, index) => ({
          label: each.label,
          icon: each.icon,
          picked: each.look === look,
          ...(index === 0 && { divider: true, heading: 'Zeigen als' }),
          onSelect: () => show(each.look),
        }))
      : []),
  ];
}
