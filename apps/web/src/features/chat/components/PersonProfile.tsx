import { useLocation } from 'react-router';
import type { AccountAuthor } from '@slider/shared';
import type { usePerson } from '@/lib/api';
import { authorPicture } from '@/lib/author-picture';
import { usePersonPicture } from '@/lib/people-pictures';
import { openSettings } from '@/lib/settings-panel';
import { useCallsOrNull } from '@/features/calls';
import { AreaMark } from '@/features/cloud';
import { ROLE_LABELS } from '@/features/workspaces';
import {
  PanelBody,
  PanelFact,
  PanelFoot,
  PanelHead,
  PanelNote,
  PanelRow,
  PanelSection,
  PanelTool,
} from '@/components/panel';
import { useChat } from '../hooks/useChat';
import { useOpenPerson } from '../hooks/useOpenPerson';
import { useWriteMailTo } from '../hooks/useWriteMailTo';
import { birthdayText, longDay, telHref, todayMonthDay } from '../lib/person';
import { InlineButton, Link as TextLink } from '@/components/ui/link';
import { ChatCircleIcon, EnvelopeSimpleIcon, PhoneIcon } from '@phosphor-icons/react';
import { t } from '@/lib/i18n';

/** Guests see the others' addresses masked: nothing to write to. */
const masked = (email: string) => email.includes('…');

/**
 * A person's profile in the panel beside the page: their face across it with
 * the name on it, role and since when they are
 * in the workspace, how to reach them, their areas (those the caller sees, with what they do there; a
 * click opens the area's chat). Phone and birthday are the person's own (Einstellungen › Profil);
 * what is not given is left out.
 */
export function PersonProfile({
  person,
  query,
  onClose,
}: {
  person: AccountAuthor;
  /** What the workspace knows of them. */
  query: ReturnType<typeof usePerson>;
  onClose: () => void;
}) {
  const ui = useChat();
  const own = person.id === ui.me.id;
  const picture = usePortrait(person);
  const profile = query.data;
  const channelOf = (areaId: string) =>
    ui.home?.areas.find((area) => area.id === areaId)?.channels[0];
  const birthdayToday = !!profile?.birthday && profile.birthday.slice(5) === todayMonthDay();

  return (
    <section
      aria-label={t('Profil von {{name}}', { name: person.name })}
      className="flex min-h-0 flex-1 flex-col"
    >
      <PanelHead
        title={person.name}
        cover={picture}
        closeLabel={t('Profil schließen (Esc)')}
        onClose={onClose}
      />
      <PanelBody>
        {query.isError && <PanelNote>{query.error.message}</PanelNote>}
        {profile && (
          <>
            <PanelFact label={t('Rolle')}>{ROLE_LABELS[profile.role]}</PanelFact>
            <PanelFact label={t('Dabei seit')}>
              {longDay.format(new Date(profile.joinedAt))}
            </PanelFact>
            <PanelFact label={t('E-Mail')}>
              {masked(profile.email) ? (
                profile.email
              ) : (
                <TextLink href={`mailto:${profile.email}`}>{profile.email}</TextLink>
              )}
            </PanelFact>
            {profile.phone && (
              <PanelFact label={t('Telefon')}>
                <TextLink href={telHref(profile.phone)}>{profile.phone}</TextLink>
              </PanelFact>
            )}
            {profile.birthday && (
              <PanelFact label={t('Geburtstag')}>
                {birthdayText(profile.birthday)}
                {birthdayToday && t(' | heute')}
              </PanelFact>
            )}
            {own && (!profile.phone || !profile.birthday) && (
              <PanelNote>
                {/* One child: the note is a flex box, which would swallow the blanks. */}
                <span>
                  {t('Telefon und Geburtstag trägst du unter')}{' '}
                  <InlineButton onPress={() => openSettings('profil')}>
                    {t('Einstellungen › Profil')}
                  </InlineButton>{' '}
                  {t('ein.')}
                </span>
              </PanelNote>
            )}
            {/* None to name is not „in none“: an Unterbereich open to all above is left out. */}
            {profile.areas.length > 0 && (
              <PanelSection title={t('Bereiche')}>
                {profile.areas.map((area) => {
                  const channel = channelOf(area.id);
                  return (
                    <PanelRow key={area.id} mark={<AreaMark area={area} />} more={area.title}>
                      {channel ? (
                        // As wide as the row leaves it: more to hit than its words.
                        <TextLink href={ui.pathOf(channel)} className="block truncate">
                          {area.name}
                        </TextLink>
                      ) : (
                        area.name
                      )}
                    </PanelRow>
                  );
                })}
              </PanelSection>
            )}
          </>
        )}
      </PanelBody>
      {!own && profile && <PersonTools userId={person.id} email={profile.email} />}
    </section>
  );
}

/**
 * What one does with a colleague, as on a mail's person and in their chat's head. The mail's sign an
 * envelope: alone, a pencil says „Umbenennen“ in a panel's foot.
 */
function PersonTools({ userId, email }: { userId: string; email: string }) {
  const ui = useChat();
  const { pathname } = useLocation();
  const openPerson = useOpenPerson();
  const writeMailTo = useWriteMailTo();
  const calls = useCallsOrNull();
  const channel = ui.home?.direct.find((each) => each.person?.id === userId);
  // Beside their chat there is nothing to open.
  const inChat = !!channel && pathname === ui.pathOf(channel);
  // A call as `CallButtons` has it: opened, joined or started, in the chat there is.
  const active = !!channel && calls?.snap.active?.channelId === channel.id;
  const running =
    !!channel &&
    [...(calls?.snap.calls.values() ?? [])].some(
      (call) => call.channelId === channel.id && call.peers.length > 0,
    );
  const canCall = !!calls?.snap.me && !!channel && (active || running || channel.canWrite);
  if (inChat && !canCall && masked(email)) return null;
  return (
    <PanelFoot>
      {!inChat && (
        <PanelTool label={t('Nachricht schreiben')} onPress={() => openPerson(userId)}>
          <ChatCircleIcon />
        </PanelTool>
      )}
      {!masked(email) && (
        <PanelTool
          label={t('Mail schreiben')}
          onPress={() => {
            if (!writeMailTo(email)) window.location.href = `mailto:${email}`;
          }}
        >
          <EnvelopeSimpleIcon />
        </PanelTool>
      )}
      {calls && channel && canCall && (
        <PanelTool
          label={active ? t('Im Anruf') : running ? t('Beitreten') : t('Anrufen')}
          isDisabled={!active && calls.snap.joining !== null}
          onPress={() =>
            active ? calls.enlarge() : void calls.client.join(channel.id, { video: false })
          }
        >
          <PhoneIcon />
        </PanelTool>
      )}
    </PanelFoot>
  );
}

/** A person's own picture (Konto › Profil) where they chose one, else the same as their `UserAvatar` has. */
function usePortrait(person: AccountAuthor): string {
  const own = usePersonPicture(person.type === 'owner' ? person.id : undefined);
  return own ?? authorPicture(person);
}

/** The person's picture (`usePortrait`) filling their tile (`PictureTile` has its size and corners). */
export function Portrait({ person }: { person: AccountAuthor }) {
  return (
    <img src={usePortrait(person)} alt="" draggable={false} className="size-full object-cover" />
  );
}
