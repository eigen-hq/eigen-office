import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useActiveSection } from './useActiveSection';
import { Button } from '@/components/ui/button';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';

/**
 * The page's groups at its side, each with its icon, the one being read picked (shadcn's
 * `secondary`, the others `ghost`). Sticks while the page scrolls; a click scrolls to the group.
 * Only groups on the page are listed: a section that shows only to some (admins, a setting) leaves
 * its entry out while it is not there.
 */
export function SectionNav({
  sections,
  className,
}: {
  sections: readonly { id: string; title: string; icon: PhosphorIcon }[];
  className?: string;
}) {
  const shown = useShownSections(sections);
  const { active, go } = useActiveSection(shown.map((section) => section.id));
  // Before the first group is reached (or its group gone): the first.
  const current = shown.some((section) => section.id === active) ? active : shown[0]?.id;

  return (
    <nav aria-label="Abschnitte" className={cn('sticky top-8', className)}>
      <ul className="flex flex-col gap-1">
        {shown.map((section) => {
          const picked = section.id === current;
          return (
            <li key={section.id}>
              <Button
                variant={picked ? 'secondary' : 'ghost'}
                size="lg"
                aria-current={picked ? 'location' : undefined}
                onPress={() => go(section.id)}
                className="w-full justify-start"
              >
                <section.icon data-icon="inline-start" />
                {section.title}
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The sections whose group is on the page – watched, as groups come and go with their data. */
function useShownSections<T extends { id: string }>(sections: readonly T[]): readonly T[] {
  const key = sections.map((section) => section.id).join(' ');
  const [present, setPresent] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setPresent(
        key
          .split(' ')
          // An empty group: its section shows only to others (`empty:hidden`).
          .filter((id) => id && document.getElementById(id)?.firstElementChild)
          .join(' '),
      );
    };
    update();
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(update);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [key]);
  // Before the first look: all of them.
  if (present === null) return sections;
  const ids = present.split(' ');
  return sections.filter((section) => ids.includes(section.id));
}
