/*
 * Demo conversations (the user, 2026-12-26): the dev owner's chats with the demo colleagues, a
 * group, and the areas' own chats – with answers, reactions, a thread, something pinned and some
 * not read yet – and the colleagues put into the areas. Joined here when missing, as the area
 * „Website-Relaunch“ is made (`seed:todos`); the other areas only where they are there.
 *
 *   bun run seed:chats                        # the dev owner's first workspace
 *   bun run seed:chats -- --workspace <id|name>
 *
 * The messages lie in the past, counted from now, among those already there: a conversation is
 * numbered anew by time. Written straight into the tables, not posted: nobody gets a push. Again:
 * a conversation that has its demo messages stays as it is.
 *
 * With the API stopped – PGlite bears one process (`docs/agent-notes.md`).
 */
import { createHash } from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { mentionsAll, mentionsIn } from '@slider/shared';
import { chatHome, createGroup, openDirect } from '../services/chat';
import { createArea, setAreaMembers } from '../services/cloud/areas';
import { upsertUser } from '../services/users';
import {
  chatChannels,
  chatMembers,
  chatMessages,
  chatReactions,
  cloudAreaMembers,
  cloudAreas,
  workspaceMembers,
} from './schema';
import { PEOPLE } from './seed-data';
import { seedSetup } from './seed-setup';

type Who = keyof typeof PEOPLE | 'me';

interface Line {
  by: Who;
  /** `[days ago, 'HH:MM']`, or so many minutes ago. */
  at: [number, string] | number;
  text: string;
  /** What others call it by (`replyTo`, `thread`). */
  key?: string;
  replyTo?: string;
  thread?: string;
  pinned?: Who;
  reactions?: Partial<Record<Who, string>>;
}

/** The last ones the owner has not read, `unread` of them. */
interface Talk {
  lines: Line[];
  unread?: number;
}

const { deps, db, owner, workspace, close } = await seedSetup();
const workspaceId = workspace.id;
const now = new Date();
const MINUTE = 60_000;

const people = { me: { id: owner.id, name: owner.name } } as Record<
  Who,
  { id: string; name: string }
>;
for (const [who, person] of Object.entries(PEOPLE)) {
  const { id, name } = await upsertUser(db, person);
  await db
    .insert(workspaceMembers)
    .values({ workspaceId, userId: id, role: 'member', createdAt: now })
    .onConflictDoNothing();
  people[who as Who] = { id, name };
}
const me = `@${owner.name}`;

// ── What they say ───────────────────────────────────────────────────────────

const DIRECT: Partial<Record<Who, Talk>> = {
  biene: {
    lines: [
      { by: 'biene', at: [4, '09:04'], text: 'Guten Morgen! Hast du kurz Zeit für das Angebot?' },
      { by: 'me', at: [4, '09:11'], text: 'Klar, schick rüber.' },
      {
        by: 'biene',
        at: [4, '09:13'],
        key: 'offer',
        text: 'Es geht um Position 3: 12 Stunden für die Fotos. Der Kunde fragt, ob das auch in 8 geht.',
      },
      {
        by: 'me',
        at: [4, '09:26'],
        replyTo: 'offer',
        text: 'Mit 8 wird es eng. Ich würde 10 anbieten und dafür die Nachbearbeitung getrennt ausweisen, dann sieht er, wofür er zahlt.',
        reactions: { biene: '👍' },
      },
      { by: 'biene', at: [4, '09:28'], text: 'Gute Idee, so mache ich es.' },
      { by: 'biene', at: [4, '15:42'], text: 'Er hat zugesagt! Unterschrieben kommt es morgen.' },
      { by: 'me', at: [4, '15:44'], text: 'Stark, danke dir!', reactions: { biene: '🎉' } },
      { by: 'biene', at: 95, text: 'Das unterschriebene Angebot ist da, liegt bei den Dateien.' },
      { by: 'me', at: 88, text: 'Gesehen, die Rechnung über den Abschlag mache ich fertig.' },
      { by: 'biene', at: 86, text: 'Perfekt. Dann schönen Abend dir!' },
    ],
  },
  ben: {
    lines: [
      { by: 'ben', at: [2, '10:20'], text: 'Der Drucker im ersten Stock spinnt wieder.' },
      { by: 'me', at: [2, '10:31'], text: 'Papierstau oder das mit dem Netzwerk?' },
      {
        by: 'ben',
        at: [2, '10:33'],
        text: 'Netzwerk. Nach dem Neustart ging es zwei Seiten lang, dann war er wieder weg.',
      },
      { by: 'me', at: [2, '10:40'], text: 'Dann hängt er noch am alten WLAN. Ich schaue nachher.' },
      { by: 'me', at: [2, '14:05'], text: 'Hängt jetzt am Kabel. Probier mal bitte.' },
      { by: 'ben', at: [2, '14:12'], text: 'Läuft! 40 Seiten am Stück.', reactions: { me: '🙌' } },
      { by: 'ben', at: 210, text: 'Kannst du mir noch den Zugang zum Kalender vom Team geben?' },
      { by: 'me', at: 195, text: 'Ist eingerichtet, einmal neu laden.' },
      { by: 'ben', at: 193, text: 'Da ist er, danke!' },
    ],
  },
  anna: {
    lines: [
      { by: 'anna', at: [3, '11:02'], text: 'Die Fotos vom Team sind fertig, 34 Stück.' },
      {
        by: 'me',
        at: [3, '11:08'],
        text: 'Super! Sind Hochformate dabei? Für die Startseite brauchen wir zwei.',
      },
      {
        by: 'anna',
        at: [3, '11:15'],
        text: 'Ja, vier. Mein Favorit ist das am Fenster, da schauen alle natürlich.',
      },
      { by: 'me', at: [3, '11:17'], text: 'Dann nehmen wir das.', reactions: { anna: '❤️' } },
      {
        by: 'anna',
        at: [1, '16:30'],
        text: 'Ich habe die Farben noch etwas ruhiger gemacht, wie es der Kunde wollte.',
      },
      {
        by: 'me',
        at: [1, '16:52'],
        text: 'Viel besser so. Legst du sie in den Bereich vom Relaunch?',
      },
      { by: 'anna', at: [1, '16:53'], text: 'Mache ich gleich.' },
    ],
  },
  lena: {
    unread: 2,
    lines: [
      { by: 'lena', at: [5, '08:47'], text: 'Morgen! Der Kunde möchte den Termin vorziehen.' },
      { by: 'me', at: [5, '08:55'], text: 'Auf wann denn?' },
      {
        by: 'lena',
        at: [5, '08:56'],
        text: 'Eine Woche früher. Schaffen wir das mit der Startseite?',
      },
      {
        by: 'me',
        at: [5, '09:10'],
        text: 'Wenn die Texte bis dahin stehen, ja. Die Unterseiten kämen dann eine Woche später.',
      },
      {
        by: 'lena',
        at: [5, '09:12'],
        text: 'Damit kann er leben. Ich gebe ihm Bescheid.',
        reactions: { me: '👍' },
      },
      { by: 'lena', at: [1, '13:20'], text: 'Kurzer Stand: Domain ist umgezogen, Mails laufen.' },
      { by: 'me', at: [1, '13:31'], text: 'Top, dann ist der größte Brocken weg.' },
      {
        by: 'lena',
        at: 24,
        text: 'Ich habe die Notizen vom Anruf aufgeschrieben. Magst du kurz drüberschauen?',
      },
      { by: 'lena', at: 22, text: 'Es eilt nicht, morgen reicht völlig.' },
    ],
  },
  max: {
    lines: [
      { by: 'me', at: [2, '15:03'], text: 'Wie weit bist du mit dem Kontaktformular?' },
      {
        by: 'max',
        at: [2, '15:09'],
        text: 'Pflichtfelder und Antwortmail gehen. Es fehlt noch der Spam-Schutz.',
      },
      { by: 'me', at: [2, '15:10'], text: 'Bitte ohne Bilderrätsel, das nervt alle.' },
      {
        by: 'max',
        at: [2, '15:14'],
        text: 'Keine Sorge. Ein unsichtbares Feld und eine Zeitprüfung, davon merkt niemand etwas.',
        reactions: { me: '👌' },
      },
      {
        by: 'max',
        at: 320,
        text: 'Ist auf der Testseite. 50 Spam-Mails geschickt, keine kam durch.',
      },
      { by: 'me', at: 301, text: 'Klasse Arbeit!' },
    ],
  },
  maxMuster: {
    lines: [
      { by: 'maxMuster', at: [6, '12:10'], text: 'Welcher Ordner ist für die Verträge gedacht?' },
      { by: 'me', at: [6, '12:24'], text: '„Verträge“ direkt oben, nach Jahr sortiert.' },
      { by: 'maxMuster', at: [6, '12:25'], text: 'Gefunden. Ich räume die alten gleich mit ein.' },
      { by: 'me', at: [6, '12:26'], text: 'Du bist ein Held.', reactions: { maxMuster: '😄' } },
    ],
  },
  jonas: {
    unread: 1,
    lines: [
      { by: 'jonas', at: [1, '09:30'], text: 'Kommst du heute mit zum Laufen?' },
      { by: 'me', at: [1, '09:41'], text: 'Bei dem Wetter? Nur wenn es danach Kaffee gibt.' },
      {
        by: 'jonas',
        at: [1, '09:42'],
        text: 'Kaffee und Kuchen. Mein letztes Angebot.',
        reactions: { me: '😂' },
      },
      { by: 'me', at: [1, '09:43'], text: 'Überredet, 17 Uhr am Eingang.' },
      { by: 'jonas', at: [1, '18:55'], text: '6,4 Kilometer! Ich spüre meine Beine nicht mehr.' },
      { by: 'me', at: [1, '19:20'], text: 'Und der Kuchen war es wert.' },
      { by: 'jonas', at: 41, text: 'Nächste Woche wieder? Dann schaffen wir die sieben.' },
    ],
  },
  sophie: {
    lines: [
      {
        by: 'sophie',
        at: [2, '08:58'],
        text: 'Ich sitze an den Texten für die Leistungen. Du oder Sie?',
      },
      { by: 'me', at: [2, '09:06'], text: 'Sie, der Kunde ist da eher klassisch.' },
      {
        by: 'sophie',
        at: [2, '11:47'],
        text: 'Erster Entwurf für den Einstieg:\n\n„Wir planen, bauen und kümmern uns. Damit Sie sich um Ihr Geschäft kümmern können.“',
        key: 'draft',
      },
      {
        by: 'me',
        at: [2, '11:55'],
        replyTo: 'draft',
        text: 'Schön kurz. Zweimal „kümmern“ stört mich noch ein bisschen.',
      },
      { by: 'sophie', at: [2, '12:01'], text: 'Stimmt. „Damit Sie den Kopf frei haben.“?' },
      { by: 'me', at: [2, '12:02'], text: 'Das ist es!', reactions: { sophie: '🎉' } },
    ],
  },
  clara: {
    lines: [
      {
        by: 'clara',
        at: [3, '14:15'],
        text: 'Mir fehlen noch zwei Belege von dir: Bahn und das Hotel.',
      },
      { by: 'me', at: [3, '14:40'], text: 'Bahn habe ich, das Hotel schickt die Rechnung noch.' },
      { by: 'clara', at: [3, '14:41'], text: 'Kein Stress, ich schließe erst Ende der Woche ab.' },
      { by: 'me', at: [1, '10:12'], text: 'Hotel ist da, beide liegen in deinem Ordner.' },
      {
        by: 'clara',
        at: [1, '10:15'],
        text: 'Danke, damit bin ich durch!',
        reactions: { me: '🙏' },
      },
    ],
  },
};

const GROUPS: { name: string; members: Who[]; talk: Talk }[] = [
  {
    name: 'Mittagessen',
    members: ['jonas', 'ben', 'sophie', 'clara', 'biene'],
    talk: {
      lines: [
        { by: 'jonas', at: [1, '11:20'], text: 'Hunger! Wer kommt mit?' },
        { by: 'sophie', at: [1, '11:22'], text: 'Ich! Bitte nicht schon wieder Pizza.' },
        {
          by: 'ben',
          at: [1, '11:23'],
          text: 'Was hast du gegen Pizza?',
          reactions: { jonas: '😂', biene: '😂' },
        },
        {
          by: 'clara',
          at: [1, '11:26'],
          text: 'Der neue Laden am Markt hat Suppen und Currys. Um 12:15 ist noch Platz für sechs.',
          reactions: { sophie: '👍', jonas: '👍', ben: '👍', me: '👍' },
        },
        { by: 'me', at: [1, '11:28'], text: 'Bin dabei, komme direkt aus dem Termin.' },
        {
          by: 'biene',
          at: [1, '11:29'],
          text: 'Haltet mir einen Platz frei, ich brauche fünf Minuten länger.',
        },
        {
          by: 'ben',
          at: [1, '13:30'],
          text: 'Okay, das Curry war besser als Pizza.',
          reactions: { sophie: '🎉', clara: '😄' },
        },
      ],
    },
  },
];

/** By the area's name; `''`: the workspace's own. `people`: who is put into it, as what. */
const AREAS: { area: string; people?: Partial<Record<Who, string | null>>; talk: Talk }[] = [
  {
    area: '',
    talk: {
      lines: [
        {
          by: 'clara',
          at: [6, '09:00'],
          text: 'Guten Morgen @alle! Bitte tragt euren Urlaub für das erste Quartal bis Ende des Monats ein.',
          pinned: 'clara',
          reactions: { me: '👍', jonas: '👍', lena: '👍', ben: '👍' },
          key: 'holiday',
        },
        { by: 'ben', at: [6, '09:14'], thread: 'holiday', text: 'Zählen halbe Tage auch?' },
        {
          by: 'clara',
          at: [6, '09:16'],
          thread: 'holiday',
          text: 'Ja, einfach „halber Tag“ dazuschreiben.',
        },
        {
          by: 'lena',
          at: [4, '16:20'],
          text: 'Kleine gute Nachricht: Der Kunde vom Relaunch hat um ein Jahr verlängert.',
          reactions: { me: '🎉', anna: '🎉', max: '🎉', sophie: '🎉', biene: '❤️' },
        },
        { by: 'anna', at: [4, '16:24'], text: 'Wie schön! Das haben wir uns verdient.' },
        {
          by: 'maxMuster',
          at: [2, '08:35'],
          text: 'Heute ist von 12 bis 13 Uhr das Internet weg, der Anschluss wird getauscht.',
        },
        {
          by: 'jonas',
          at: [2, '08:37'],
          text: 'Also Mittagspause für alle.',
          reactions: { ben: '😂', sophie: '😂', me: '😂' },
        },
        {
          by: 'maxMuster',
          at: [2, '12:48'],
          text: 'Sind schon fertig, alles läuft wieder. Und deutlich schneller.',
        },
        {
          by: 'sophie',
          at: [1, '15:05'],
          text: 'In der Küche steht Kuchen, bedient euch.',
          reactions: { jonas: '😍', ben: '🏃' },
        },
        { by: 'biene', at: [1, '15:21'], text: 'War. In der Küche war Kuchen.' },
      ],
    },
  },
  {
    area: 'Website-Relaunch',
    people: {
      me: null,
      lena: 'Projektleitung',
      anna: 'Bilder',
      max: 'Entwicklung',
      sophie: 'Texte',
    },
    talk: {
      unread: 2,
      lines: [
        {
          by: 'lena',
          at: [5, '10:00'],
          text: 'Willkommen im Relaunch! Der Plan in Kürze:\n\n- Startseite zuerst, der Termin ist eine Woche nach vorn gerückt\n- Danach die Unterseiten\n- Zum Schluss Umzug und alte Seite abschalten',
          pinned: 'lena',
          reactions: { me: '👍', anna: '👍', max: '👍', sophie: '👍' },
        },
        {
          by: 'sophie',
          at: [5, '10:08'],
          text: 'Texte für Startseite und Leistungen übernehme ich.',
        },
        { by: 'max', at: [5, '10:11'], text: 'Ich baue das Gerüst und das Kontaktformular.' },
        {
          by: 'lena',
          at: [3, '14:02'],
          key: 'feedback',
          text: 'Rückmeldung vom Kunden: Farben ruhiger, Kontakt weiter nach oben, Preise ohne Sternchen.',
        },
        {
          by: 'anna',
          at: [3, '14:09'],
          replyTo: 'feedback',
          text: 'Farben mache ich. Reicht es, das Blau zurückzunehmen?',
        },
        { by: 'lena', at: [3, '14:15'], text: 'Ja, und die Bilder dürfen etwas wärmer sein.' },
        {
          by: 'max',
          at: [3, '14:20'],
          thread: 'feedback',
          text: 'Kontakt als Knopf oben rechts, oder als eigener Abschnitt?',
        },
        {
          by: 'me',
          at: [3, '14:26'],
          thread: 'feedback',
          text: 'Beides: Der Knopf springt zum Abschnitt.',
        },
        { by: 'max', at: [3, '14:27'], thread: 'feedback', text: 'Alles klar, baue ich so.' },
        {
          by: 'sophie',
          at: [2, '12:10'],
          text: 'Einstieg steht: „Wir planen, bauen und kümmern uns. Damit Sie den Kopf frei haben.“',
          reactions: { lena: '❤️', me: '👏' },
        },
        { by: 'lena', at: [1, '13:25'], text: 'Domain ist umgezogen, die Mails kommen an.' },
        {
          by: 'anna',
          at: [1, '17:04'],
          text: 'Neue Bilder liegen im Ordner, 34 Stück. Meine Auswahl für die Startseite sind die ersten vier.',
        },
        {
          by: 'max',
          at: 300,
          text: 'Kontaktformular ist auf der Testseite, mit Spam-Schutz. Bitte einmal alle ausprobieren.',
          reactions: { lena: '🚀', me: '🚀' },
        },
        { by: 'lena', at: 62, text: 'Habe getestet, bei mir kommt alles an.' },
        {
          by: 'lena',
          at: 58,
          text: `${me} Gibst du die Startseite noch frei? Dann zeige ich sie dem Kunden.`,
        },
      ],
    },
  },
  {
    area: 'Allgemeines',
    people: {
      me: null,
      clara: 'Büro und Finanzen',
      ben: 'Technik',
      jonas: null,
      biene: 'Vertrieb',
      maxMuster: null,
    },
    talk: {
      lines: [
        {
          by: 'clara',
          at: [5, '11:30'],
          text: 'Ich bestelle heute Büromaterial. Braucht jemand etwas?',
        },
        {
          by: 'jonas',
          at: [5, '11:34'],
          text: 'Whiteboard-Stifte bitte, die schwarzen sind alle leer.',
        },
        {
          by: 'biene',
          at: [5, '11:41'],
          text: 'Und einen zweiten Bildschirm für den Platz am Fenster, falls das Budget reicht.',
        },
        {
          by: 'clara',
          at: [5, '11:52'],
          text: 'Reicht. Beides ist bestellt.',
          reactions: { biene: '🎉', jonas: '👍' },
        },
        { by: 'maxMuster', at: [3, '09:18'], text: 'Paket für uns steht unten am Empfang.' },
        { by: 'ben', at: [3, '09:25'], text: 'Hole ich. Der Bildschirm steht bis Mittag.' },
        {
          by: 'biene',
          at: [3, '13:02'],
          text: 'Danke Ben, das ist ein Unterschied wie Tag und Nacht!',
          reactions: { ben: '😊' },
        },
        { by: 'me', at: [1, '10:40'], text: 'Wer hat den Schlüssel vom Besprechungsraum?' },
        { by: 'jonas', at: [1, '10:41'], text: 'Ich, sorry! Hängt gleich wieder am Brett.' },
      ],
    },
  },
  {
    area: 'L-Unterbereich',
    people: { me: null, ben: 'Aufbau', jonas: 'Organisation', clara: null, anna: 'Gestaltung' },
    talk: {
      lines: [
        {
          by: 'jonas',
          at: [4, '10:05'],
          text: 'Unser Stand auf der Messe ist bestätigt: 12 Quadratmeter, Ecke, Halle 4.',
        },
        {
          by: 'anna',
          at: [4, '10:12'],
          text: 'Eine Ecke ist super, dann haben wir zwei offene Seiten. Ich mache einen Entwurf für die Rückwand.',
          reactions: { jonas: '👍' },
        },
        {
          by: 'ben',
          at: [4, '10:30'],
          text: 'Strom ist nur einer dabei. Für zwei Bildschirme und die Kaffeemaschine wird das knapp.',
        },
        {
          by: 'jonas',
          at: [4, '10:33'],
          text: 'Die Kaffeemaschine ist nicht verhandelbar.',
          reactions: { me: '😂', anna: '☕', clara: '😂' },
        },
        {
          by: 'clara',
          at: [4, '10:45'],
          text: 'Zweiter Anschluss kostet 90 Euro, ist im Budget. Ich buche ihn dazu.',
        },
        { by: 'me', at: [2, '16:14'], text: 'Wie viele Leute brauchen wir am Stand?' },
        {
          by: 'jonas',
          at: [2, '16:20'],
          text: 'Drei gleichzeitig, mit Ablösung nach dem Mittag. Ich mache einen Plan.',
        },
        {
          by: 'anna',
          at: [1, '14:48'],
          text: 'Entwurf für die Rückwand ist fertig: großes Bild, ein Satz, sonst nichts.',
        },
        {
          by: 'me',
          at: [1, '14:59'],
          text: 'Weniger ist mehr. Gefällt mir sehr.',
          reactions: { anna: '🙌' },
        },
      ],
    },
  },
];

// ── Putting it in ───────────────────────────────────────────────────────────

/** A message's id, the same each time: so a second run finds it. */
const idOf = (channelId: string, index: number) => {
  const hash = createHash('sha256').update(`demo-chat:${channelId}:${index}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

const timeOf = (at: Line['at']): Date => {
  if (typeof at === 'number') return new Date(now.getTime() - at * MINUTE);
  const [days, clock] = at;
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hours, minutes);
};

let talks = 0;
let messages = 0;

/** `readers`: who is in it – all have read it, only the owner not the last `unread`. */
async function plant(channelId: string, { lines, unread = 0 }: Talk, readers: Who[]) {
  const [there] = await db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(eq(chatMessages.id, idOf(channelId, 0)));
  if (there) return;
  const ids = new Map(lines.map((line, index) => [line.key, idOf(channelId, index)]));
  const idFor = (key: string | undefined) => {
    if (!key) return null;
    const id = ids.get(key);
    if (!id) throw new Error(`No line „${key}“.`);
    return id;
  };
  const everyone = readers.map((who) => people[who]);
  await db.transaction(async (tx) => {
    const old = await tx
      .select({ id: chatMessages.id, createdAt: chatMessages.createdAt })
      .from(chatMessages)
      .where(eq(chatMessages.channelId, channelId))
      .orderBy(asc(chatMessages.seq));
    const all = [
      ...old.map((each) => ({ ...each, line: null as Line | null })),
      ...lines.map((line, index) => ({
        id: idOf(channelId, index),
        createdAt: timeOf(line.at),
        line,
      })),
    ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    // Out of the way first: a number stands once in a conversation.
    await tx
      .update(chatMessages)
      .set({ seq: sql`-${chatMessages.seq}` })
      .where(eq(chatMessages.channelId, channelId));
    // What is answered before its answers: the lines stand in their order.
    for (const [index, { id, createdAt, line }] of all.entries()) {
      const seq = index + 1;
      if (!line) {
        await tx.update(chatMessages).set({ seq }).where(eq(chatMessages.id, id));
        continue;
      }
      const writer = people[line.by].id;
      const named = mentionsAll(line.text)
        ? everyone.map((each) => each.id)
        : mentionsIn(
            line.text,
            everyone.map((each) => ({ ...each, type: 'owner' as const, color: 'red' as const })),
          );
      await tx.insert(chatMessages).values({
        id,
        channelId,
        seq,
        userId: writer,
        text: line.text,
        mentions: named.filter((each) => each !== writer),
        replyTo: idFor(line.replyTo),
        threadId: idFor(line.thread),
        pinnedAt: line.pinned ? createdAt : null,
        pinnedBy: line.pinned ? people[line.pinned].id : null,
        createdAt,
      });
      const reactions = Object.entries(line.reactions ?? {});
      if (reactions.length > 0)
        await tx.insert(chatReactions).values(
          reactions.map(([who, kind]) => ({
            messageId: id,
            userId: people[who as Who].id,
            kind,
            createdAt,
          })),
        );
    }
    const lastSeq = all.length;
    await tx
      .update(chatChannels)
      .set({ lastSeq, updatedAt: all.at(-1)!.createdAt })
      .where(eq(chatChannels.id, channelId));
    for (const { id } of everyone) {
      const readSeq = id === owner.id ? lastSeq - unread : lastSeq;
      await tx
        .insert(chatMembers)
        .values({ channelId, userId: id, readSeq, createdAt: now })
        .onConflictDoUpdate({
          target: [chatMembers.channelId, chatMembers.userId],
          set: { readSeq },
        });
    }
  });
  talks++;
  messages += lines.length;
}

for (const [who, talk] of Object.entries(DIRECT)) {
  const { id } = await openDirect(deps, owner.id, workspaceId, people[who as Who].id);
  await plant(id, talk, ['me', who as Who]);
}

for (const { name, members, talk } of GROUPS) {
  const [found] = await db
    .select({ id: chatChannels.id })
    .from(chatChannels)
    .where(
      and(
        eq(chatChannels.workspaceId, workspaceId),
        eq(chatChannels.kind, 'group'),
        eq(chatChannels.name, name),
      ),
    );
  const group =
    found ??
    (await createGroup(deps, owner.id, workspaceId, {
      name,
      userIds: members.map((who) => people[who].id),
    }));
  await plant(group.id, talk, ['me', ...members]);
}

const areaNamed = async (name: string) => {
  const [area] = await db
    .select({ id: cloudAreas.id })
    .from(cloudAreas)
    .where(
      and(
        eq(cloudAreas.workspaceId, workspaceId),
        ...(name
          ? [eq(cloudAreas.name, name), eq(cloudAreas.root, false)]
          : [eq(cloudAreas.root, true)]),
      ),
    )
    .orderBy(asc(cloudAreas.createdAt))
    .limit(1);
  return area?.id;
};
if (!(await areaNamed('Website-Relaunch')))
  await createArea(deps, owner.id, workspaceId, {
    name: 'Website-Relaunch',
    description: 'Demo-Aufgaben',
    color: 'cyan',
    parentId: null,
  });
let joined = 0;
// Every area gets its own conversation as the chats are read.
await chatHome(deps, owner.id, workspaceId);
for (const { area, people: named, talk } of AREAS) {
  const areaId = await areaNamed(area);
  if (!areaId) continue;
  if (named) {
    // Who is in it stays, called as they are.
    const current = await db
      .select({ userId: cloudAreaMembers.userId, title: cloudAreaMembers.title })
      .from(cloudAreaMembers)
      .where(eq(cloudAreaMembers.areaId, areaId));
    const missing = Object.entries(named)
      .map(([who, title]) => ({ userId: people[who as Who].id, title }))
      .filter(({ userId }) => !current.some((each) => each.userId === userId));
    if (missing.length > 0) await setAreaMembers(deps, owner.id, areaId, [...current, ...missing]);
    joined += missing.length;
  }
  const [channel] = await db
    .select({ id: chatChannels.id })
    .from(chatChannels)
    .where(and(eq(chatChannels.areaId, areaId), eq(chatChannels.kind, 'area')));
  if (channel)
    await plant(
      channel.id,
      talk,
      named ? (Object.keys(named) as Who[]) : (Object.keys(people) as Who[]),
    );
}

console.info(
  `„${workspace.name}“: ${messages} demo messages in ${talks} conversations, ${joined} put into areas.`,
);
await close();
process.exit(0);
