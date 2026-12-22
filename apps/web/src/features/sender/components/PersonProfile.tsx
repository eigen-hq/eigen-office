import type { ReactNode } from 'react';
import type { AccountAuthor } from '@slider/shared';
import { usePerson } from '@/lib/api';
import { generatedAvatar } from '@slider/shared/avatars';
import { usePersonPicture } from '@/lib/people-pictures';
import { openSettings } from '@/lib/settings-panel';
import { AreaMark, AsidePart } from '@/features/cloud';
import { ROLE_LABELS } from '@/features/workspaces';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/user-avatar';
import { useSender } from '../hooks/useSender';
import { birthdayText, longDay, telHref, todayMonthDay } from '../lib/person';
import { InlineButton, Link as TextLink } from '@/components/ui/link';
import { Badge } from '@/components/ui/badge';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import {
  CalendarBlankIcon,
  EnvelopeSimpleIcon,
  PhoneIcon,
  UsersFourIcon,
  UserIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';

/**
 * The other person of a direct chat, at the top of the column beside it (no tab of its own):
 * their picture (shadcn's avatar) and under it role and since when they are in the workspace,
 * their areas (those the caller sees, with what they do there; a click opens the area's chat) and
 * how to reach them – mail, phone, birthday. No name: the chat's title has it. Phone and birthday
 * are the person's own (Konto › Profil); what is not given is left out.
 */
export function PersonProfile({ person }: { person: AccountAuthor }) {
  const ui = useSender();
  const query = usePerson(ui.workspace.id, person.id);
  const own = person.id === ui.me.id;
  const profile = query.data;
  const channelOf = (areaId: string) =>
    ui.home?.areas.find((area) => area.id === areaId)?.channels[0];
  const birthdayToday = !!profile?.birthday && profile.birthday.slice(5) === todayMonthDay();

  return (
    <section aria-label={`Profil von ${person.name}`} className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <UserAvatar author={person} size="default" nativeTitle={false} />
        {profile && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Badge variant="secondary">{ROLE_LABELS[profile.role]}</Badge>
            <span>
              Seit {longDay.format(new Date(profile.joinedAt))} in {ui.workspace.name}
            </span>
          </p>
        )}
        {query.isError && <p className="text-xs text-muted-foreground">{query.error.message}</p>}
      </div>

      {profile && (
        <AsidePart label="Bereiche" icon={UsersFourIcon}>
          {profile.areas.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {own ? 'Du bist in keinem Bereich.' : 'In keinem Bereich, den du siehst.'}
            </p>
          ) : (
            <ul aria-label="Bereiche" className="flex flex-col">
              {profile.areas.map((area) => {
                const channel = channelOf(area.id);
                // shadcn's item – a link to the area's chat where one sees it.
                return (
                  <li key={area.id}>
                    <Item size="xs" {...(channel ? { href: ui.pathOf(channel) } : {})}>
                      <ItemMedia>
                        <AreaMark area={area} />
                      </ItemMedia>
                      <ItemContent className="min-w-0">
                        <ItemTitle className="max-w-full truncate">{area.name}</ItemTitle>
                        {area.title && (
                          <ItemDescription className="truncate">{area.title}</ItemDescription>
                        )}
                      </ItemContent>
                    </Item>
                  </li>
                );
              })}
            </ul>
          )}
        </AsidePart>
      )}

      {profile && (
        <AsidePart label="Kontakt" icon={UserIcon}>
          <dl className="flex flex-col gap-2.5">
            <ContactRow icon={EnvelopeSimpleIcon} label="E-Mail">
              {profile.email.includes('…') ? (
                <span className="text-foreground">{profile.email}</span>
              ) : (
                <TextLink href={`mailto:${profile.email}`}>{profile.email}</TextLink>
              )}
            </ContactRow>
            {profile.phone && (
              <ContactRow icon={PhoneIcon} label="Telefon">
                <TextLink href={telHref(profile.phone)}>{profile.phone}</TextLink>
              </ContactRow>
            )}
            {profile.birthday && (
              <ContactRow icon={CalendarBlankIcon} label="Geburtstag">
                <span className="text-foreground">
                  {birthdayText(profile.birthday)}
                  {birthdayToday && <span className="text-muted-foreground"> | heute</span>}
                </span>
              </ContactRow>
            )}
          </dl>
          {own && (!profile.phone || !profile.birthday) && (
            <p className="mt-3 text-xs text-muted-foreground">
              Telefon und Geburtstag trägst du unter{' '}
              <InlineButton onPress={() => openSettings('account')}>Konto & Anmeldung</InlineButton>{' '}
              ein.
            </p>
          )}
        </AsidePart>
      )}
    </section>
  );
}

/**
 * The person's picture as wide as the column, a square with round corners – their own
 * (Konto › Profil) where they chose one, else the one seeded by their name, as their `Avatar`.
 */
export function Portrait({ person, className }: { person: AccountAuthor; className?: string }) {
  const own = usePersonPicture(person.type === 'owner' ? person.id : undefined);
  return (
    <img
      src={own ?? generatedAvatar(person.name)}
      alt=""
      draggable={false}
      className={cn('aspect-square w-full rounded-xl bg-muted object-cover', className)}
    />
  );
}

/** One way to reach them: its sign (its name for screen readers and on hover), the value. */
function ContactRow({
  icon: Icon,
  label,
  children,
}: {
  icon: PhosphorIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <dt title={label} className="shrink-0 text-muted-foreground">
        <Icon className="size-4" />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 truncate text-sm">{children}</dd>
    </div>
  );
}
