import { useNavigate } from 'react-router';
import {
  ArrowSquareOutIcon,
  LinkSimpleIcon,
  RectangleIcon,
  SquareIcon,
} from '@phosphor-icons/react';
import type { MenuAction } from '@/components/action-menu';
import { setPageLook, type PageLook } from '../lib/page-look';
import { usePageMayEdit, usePageNode } from './useBlockPick';
import { t } from '@/lib/i18n';

const LOOKS = [
  { look: 'link', label: t('Link'), icon: <LinkSimpleIcon /> },
  { look: 'small', label: t('Widget'), icon: <SquareIcon /> },
  { look: 'wide', label: t('Breites Widget'), icon: <RectangleIcon /> },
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
    { label: t('Öffnen'), icon: <ArrowSquareOutIcon />, onSelect: () => void navigate(href) },
    ...(mayEdit
      ? LOOKS.map((each, index) => ({
          label: each.label,
          icon: each.icon,
          picked: each.look === look,
          ...(index === 0 && { divider: true, heading: t('Zeigen als') }),
          onSelect: () => show(each.look),
        }))
      : []),
  ];
}
