import type { Icon } from '@phosphor-icons/react';
import { Button, LinkButton } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { BottomNavAction } from '@/components/ui/bottom-nav';
import { PHONE_QUERY, useInBar } from '@/lib/path-end';
import { t } from '@/lib/i18n';

type HeadButtonProps = {
  label: string;
  icon: Icon;
  /** The icon before its word („Senden“) – else after it, as what is made („Neue Mail“). */
  first?: boolean;
  /** No room for the word – on a phone never. */
  tight?: boolean;
  variant?: 'default' | 'outline' | 'ghost';
  /** Under its icon in the phone's bar, where the label is too long for it. */
  word?: string;
  isDisabled?: boolean;
  className?: string;
} & ({ href: string; onPress?: never } | { href?: never; onPress: () => void });

/**
 * The page's action in its head: word and icon, or without room the icon alone – then shadcn's
 * icon button, square: its button for words with the word hidden kept less room behind the icon
 * than before it, and the plus stood beside the middle (the user, 2026-12-23).
 */
export function HeadButton({
  label,
  // „Neue Aufgabe“, „Neuer Termin“: its sign says what.
  word = /^(Neue[rs]?|New) /.test(label) ? t('Neu') : label,
  icon: Icon,
  first,
  tight,
  href,
  onPress,
  isDisabled,
  className = 'shrink-0',
  variant = 'default',
}: HeadButtonProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  // One among the page's others there, no colour of its own.
  if (useInBar())
    return (
      <BottomNavAction
        icon={<Icon />}
        aria-label={label}
        isDisabled={isDisabled ?? false}
        {...(href === undefined ? { onPress } : { href })}
      >
        {word}
      </BottomNavAction>
    );
  const alone = phone || tight;
  const look = {
    variant,
    className,
    size: alone ? ('icon' as const) : ('default' as const),
    ...(alone && { 'aria-label': label, title: label }),
  };
  const content = alone ? (
    <Icon />
  ) : first ? (
    <>
      <Icon data-icon="inline-start" />
      {label}
    </>
  ) : (
    <>
      {label}
      <Icon data-icon="inline-end" />
    </>
  );
  return href === undefined ? (
    <Button {...look} isDisabled={isDisabled ?? false} onPress={onPress}>
      {content}
    </Button>
  ) : (
    <LinkButton {...look} href={href}>
      {content}
    </LinkButton>
  );
}
