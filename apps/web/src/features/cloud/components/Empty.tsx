import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Empty as UiEmpty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from '@/components/ui/empty';
import { type Icon as PhosphorIcon } from '@phosphor-icons/react';

/**
 * „Nothing here“ in a list (Cloud, and Sender's lists it shows): shadcn's `Empty` as it ships – its
 * symbol (`EmptyMedia variant="icon"`), what it means, what to do about it. `inline`: in a part of
 * a page (the start page's „Zuletzt geändert“) – the same.
 */
export function Empty({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: PhosphorIcon;
  title: string;
  message: string;
  action?: ReactNode;
  inline?: boolean;
}) {
  return (
    <UiEmpty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={2}>
          {title}
        </EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </UiEmpty>
  );
}

/** A list that could not be loaded – only shown when there is nothing to show instead. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <UiEmpty>
      <EmptyHeader>
        <EmptyTitle role="heading" aria-level={2}>
          Das konnte nicht geladen werden
        </EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onPress={onRetry}>
          Erneut versuchen
        </Button>
      </EmptyContent>
    </UiEmpty>
  );
}
