import { cn } from '@/lib/utils';
import { useActiveSection } from './useActiveSection';
import { useShownSections } from './useShownSections';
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
