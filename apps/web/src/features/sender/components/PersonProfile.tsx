import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import { usePerson } from '@/lib/api';
import { generatedAvatar } from '@/lib/generated-avatar';
import { usePersonPicture } from '@/lib/people-pictures';
import { routes } from '@/lib/routes';
import { AreaDot } from '@/features/cloud';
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
 * A direct chat's „Profil“: the other person as the workspace knows them – face, name, role and
 * since when they are in it, their areas (those the caller sees, with what they do there; a click
 * opens the area's chat) and, as on a contact card, how to reach them: mail, phone, birthday.
 * Phone and birthday are the person's own (Konto › Profil); what is not given is left out. One's
 * own chat with oneself shows where to give them.
 */
export function PersonProfile({ person }: { person: AccountAuthor }) {
  const ui = useSender();
  const query = usePerson(ui.workspace.id, person.id);
  const own = person.id === ui.me.id;

  if (query.isPending) return <div className="flex-1" />;
  if (query.isError) {
    return <p className="m-auto text-body text-fg-muted">{query.error.message}</p>;
  }
  const profile = query.data;
  const channelOf = (areaId: string) =>
    ui.home?.areas.find((area) => area.id === areaId)?.channels[0];
  const birthday = profile.birthday ? `${profile.birthday}T00:00:00Z` : null;
  const birthdayToday = !!profile.birthday && profile.birthday.slice(5) === todayMonthDay();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex w-full gap-10 py-4 max-md:flex-col-reverse max-md:gap-8">
        <div className="flex min-w-0 flex-1 flex-col gap-8">
          <ProfilePart title="Bereiche">
            {profile.areas.length === 0 ? (
              <p className="text-body text-fg-muted">
                {own ? 'Du bist' : `${profile.name} ist`} in keinem Bereich
                {own ? '' : ', den du siehst'}.
              </p>
            ) : (
              <ul aria-label="Bereiche" className="-mx-2 flex flex-col">
                {profile.areas.map((area) => {
                  const channel = channelOf(area.id);
                  const inner = (
                    <>
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-chip bg-surface-2">
                        <AreaDot color={area.color} size="md" />
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-body font-medium text-fg">{area.name}</span>
                        {area.title && (
                          <span className="truncate text-xs text-fg-muted">{area.title}</span>
                        )}
                      </span>
                    </>
                  );
                  const row = 'flex items-center gap-3 rounded-control-sm px-2 py-2';
                  return (
                    <li key={area.id}>
                      {channel ? (
                        <Link
                          to={ui.pathOf(channel)}
                          className={`${row} hover:bg-surface-1 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none`}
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
          </ProfilePart>

          <ProfilePart title="Kontakt">
            <dl className="flex flex-col divide-y divide-hairline">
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
              <p className="mt-3 text-xs text-fg-muted">
                Telefon und Geburtstag trägst du unter{' '}
                <TextLink to={routes.account()} size="sm">
                  Konto & Anmeldung
                </TextLink>{' '}
                ein.
              </p>
            )}
          </ProfilePart>
        </div>

        <figure className="flex w-56 shrink-0 flex-col gap-3 max-md:self-center">
          <Portrait person={person} />
          <figcaption className="flex flex-col items-center gap-1.5 text-center">
            <span className="text-xl font-semibold tracking-tight text-fg">{profile.name}</span>
            <Badge>{ROLE_LABELS[profile.role]}</Badge>
            <span className="text-body text-fg-muted">
              Seit {longDay.format(new Date(profile.joinedAt))} in {ui.workspace.name}
            </span>
          </figcaption>
        </figure>
      </div>
    </div>
  );
}

/**
 * The person's picture large, as on a contact card: a square with round corners – their own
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

function ProfilePart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-fg">{title}</h2>
      {children}
    </section>
  );
}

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
    <div className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <Icon name={icon} size={18} className="shrink-0 text-fg-subtle" />
      <dt className="w-24 shrink-0 text-body text-fg-muted">{label}</dt>
      <dd className="min-w-0 truncate text-body">{children}</dd>
    </div>
  );
}
