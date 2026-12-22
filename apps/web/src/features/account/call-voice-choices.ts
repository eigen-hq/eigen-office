import type { CallVoice } from '@slider/shared';

/**
 * The call voices as they are picked in `/einstellungen`: a speaker and – where the service offers
 * one in several moods („Paul - Sad“, „Paul - Neutral“ …) – a mood.
 */

/** One voice of a speaker: its id and its mood in words (`null`: the speaker plain, „Standard“). */
interface VoiceMood {
  id: string;
  mood: string | null;
}

/** A speaker – its voices, the one taken first (neutral) leading. */
interface VoiceSpeaker {
  key: string;
  name: string;
  gender: CallVoice['gender'];
  moods: VoiceMood[];
}

/** „Paul - Sad“ → Paul, Sad. */
const WITH_MOOD = /^(.+?)\s+[-–]\s+(.+)$/;
/** The service's moods in German; one it adds later shows as it names it. */
const MOODS: Record<string, string> = {
  neutral: 'Neutral',
  angry: 'Wütend',
  calm: 'Ruhig',
  cheerful: 'Heiter',
  confident: 'Selbstsicher',
  confused: 'Verwirrt',
  curious: 'Neugierig',
  excited: 'Begeistert',
  frustrated: 'Genervt',
  happy: 'Fröhlich',
  jealous: 'Eifersüchtig',
  jealousy: 'Eifersüchtig',
  sad: 'Traurig',
  sarcasm: 'Sarkastisch',
  sarcastic: 'Sarkastisch',
  shameful: 'Beschämt',
};
const byGerman = new Intl.Collator('de').compare;

export const genderLabel = (gender: CallVoice['gender']) =>
  gender === 'female' ? 'weiblich' : gender === 'male' ? 'männlich' : null;

export const moodLabel = (mood: string | null) =>
  mood === null ? 'Standard' : (MOODS[mood.toLowerCase()] ?? mood);

/** Plain first, then neutral, then the moods by their German names. */
const moodRank = (mood: VoiceMood) =>
  mood.mood === null ? 0 : mood.mood.toLowerCase() === 'neutral' ? 1 : 2;

/** The voices by speaker and mood, both by name. */
export function voiceChoices(voices: readonly CallVoice[]): VoiceSpeaker[] {
  const speakers = new Map<string, VoiceSpeaker>();
  for (const voice of voices) {
    const [, name = voice.name, mood = null] = WITH_MOOD.exec(voice.name.trim()) ?? [];
    const key = name.toLowerCase();
    const found = speakers.get(key);
    if (found) found.moods.push({ id: voice.id, mood });
    else speakers.set(key, { key, name, gender: voice.gender, moods: [{ id: voice.id, mood }] });
  }
  return [...speakers.values()]
    .map((speaker) => ({
      ...speaker,
      moods: speaker.moods.sort(
        (a, b) => moodRank(a) - moodRank(b) || byGerman(moodLabel(a.mood), moodLabel(b.mood)),
      ),
    }))
    .sort((a, b) => byGerman(a.name, b.name));
}

/** Where a voice stands in {@link voiceChoices}; `null` one offered no more. */
export function placeOf(speakers: readonly VoiceSpeaker[], id: string) {
  for (const speaker of speakers) {
    const mood = speaker.moods.find((each) => each.id === id);
    if (mood) return { speaker, mood };
  }
  return null;
}

/** „Paul“, or „Paul (Traurig)“ where the speaker has moods. */
export function voiceName(speaker: VoiceSpeaker, mood: VoiceMood): string {
  return speaker.moods.length > 1 ? `${speaker.name} (${moodLabel(mood.mood)})` : speaker.name;
}

/** The voice to take on another speaker: the same mood where it has it, else its first. */
export function sameMood(speaker: VoiceSpeaker, mood: VoiceMood | null): VoiceMood {
  const wanted = mood?.mood?.toLowerCase();
  return (
    speaker.moods.find((each) => (each.mood?.toLowerCase() ?? null) === (wanted ?? null)) ??
    speaker.moods[0]!
  );
}
