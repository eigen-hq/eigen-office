import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import { usePerson } from '@/lib/api';
import { generatedAvatar } from '@/lib/generated-avatar';
import { usePersonPicture } from '@/lib/people-pictures';
import { routes } from '@/lib/routes';
import { AreaDot, AsidePart } from '@/features/cloud';
import { ROLE_LABELS } from '@/features/workspaces';
import { Badge, Icon, TextLink, type IconName } from '@/ui';
import { useSender } from '../hooks/useSender';

/** „12. März 2024“ – a whole day, as the server stored it (UTC, so no day slips). */
const longDay = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
/** „12. März“ – a birthday without its year: the others see the day, not the age. */
const birthDay = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** Today's `MM-DD` here, to tell a birthday that is today. */
const todayMonthDay = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** A phone number as a `tel:` link: digits and a leading „+“ only. */
const telHref = (phone: string) => `tel:${phone.replace(/(?!^\+)[^\d]/g, '')}`;

/**
 * The other person of a direct chat, at the top of the column beside it (the user, 2026-12-01 –
 * no tab of its own): their picture as wide as the column and under it role and since when they
 * are in the workspace, their areas (those the caller sees, with what they do there; a click
 * opens the area's chat) and how to reach them – mail, phone, birthday. No name: the chat's title
 * has it. Phone and birthday are the person's own (Konto › Profil); what is not given is left out.
 */
export function PersonProfile({ person }: { person: AccountAuthor }) {
  const ui = useSender();
  const query = usePerson(ui.workspace.id, person.id);
  const own = person.id === ui.me.id;
  const profile = query.data;
  const channelOf = (areaId: string) =>
    ui.home?.areas.find((area) => area.id === areaId)?.channels[0];
  const birthday = profile?.birthday ? `${profile.birthday}T00:00:00Z` : null;
  const birthdayToday = !!profile?.birthday && profile.birthday.slice(5) === todayMonthDay();

  return (
    <section aria-label={`Profil von ${person.name}`} className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <Portrait person={person} />
        {profile && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-fg-muted">
            <Badge>{ROLE_LABELS[profile.role]}</Badge>
            <span>
              Seit {longDay.format(new Date(profile.joinedAt))} in {ui.workspace.name}
            </span>
          </p>
        )}
        {query.isError && <p className="text-caption text-fg-muted">{query.error.message}</p>}
      </div>

      {profile && (
        <AsidePart label="Bereiche" icon="workspaces">
          {profile.areas.length === 0 ? (
            <p className="text-caption text-fg-muted">
              {own ? 'Du bist in keinem Bereich.' : 'In keinem Bereich, den du siehst.'}
            </p>
          ) : (
            <ul aria-label="Bereiche" className="flex flex-col">
              {profile.areas.map((area) => {
                const channel = channelOf(area.id);
                const inner = (
                  <>
                    <AreaDot color={area.color} size="md" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-body text-fg">{area.name}</span>
                      {area.title && (
                        <span className="truncate text-caption text-fg-muted">{area.title}</span>
                      )}
                    </span>
                  </>
                );
                const row = 'flex items-center gap-3 rounded-control px-1 py-1.5';
                return (
                  <li key={area.id}>
                    {channel ? (
                      <Link
                        to={ui.pathOf(channel)}
                        className={`${row} transition-colors hover:bg-surface-1 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none`}
                      >
                        {inner}
                      </Link>
                    ) : (
                      <span className={row}>{inner}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </AsidePart>
      )}

      {profile && (
        <AsidePart label="Kontakt" icon="person">
          <dl className="flex flex-col gap-2.5">
            <ContactRow icon="mail" label="E-Mail">
              {profile.email.includes('…') ? (
                <span className="text-fg">{profile.email}</span>
              ) : (
                <TextLink variant="inline" href={`mailto:${profile.email}`}>
                  {profile.email}
                </TextLink>
              )}
            </ContactRow>
            {profile.phone && (
              <ContactRow icon="call" label="Telefon">
                <TextLink variant="inline" href={telHref(profile.phone)}>
                  {profile.phone}
                </TextLink>
              </ContactRow>
            )}
            {birthday && (
              <ContactRow icon="calendar" label="Geburtstag">
                <span className="text-fg">
                  {birthDay.format(new Date(birthday))}
                  {birthdayToday && <span className="text-fg-muted"> | heute</span>}
                </span>
              </ContactRow>
            )}
          </dl>
          {own && (!profile.phone || !profile.birthday) && (
            <p className="mt-3 text-caption text-fg-muted">
              Telefon und Geburtstag trägst du unter{' '}
              <TextLink to={routes.account()} size="sm">
                Konto & Anmeldung
              </TextLink>{' '}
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
function Portrait({ person }: { person: AccountAuthor }) {
  const own = usePersonPicture(person.type === 'owner' ? person.id : undefined);
  return (
    <img
      src={own ?? generatedAvatar(person.name)}
      alt=""
      draggable={false}
      className="aspect-square w-full rounded-panel bg-placeholder object-cover"
    />
  );
}

/** One way to reach them: its sign (its name for screen readers and on hover), the value. */
function ContactRow({
  icon,
  label,
  children,
}: {
  icon: IconName;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-1">
      <dt title={label} className="shrink-0 text-fg-subtle">
        <Icon name={icon} size={18} />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 truncate text-body">{children}</dd>
    </div>
  );
}
