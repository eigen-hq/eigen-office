import { useEffect, useMemo, useRef, useState } from 'react';
import { callVoiceSample, useCallVoice, usePickCallVoice } from '@/lib/api';
import { genderLabel, moodLabel, placeOf, sameMood, voiceChoices } from '../call-voice-choices';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { SettingGroup, SettingRow, SettingSelect, SettingValue } from '@/components/settings';
import { type ShowToast } from '@/lib/toast';
import { PlayIcon, SquareIcon } from '@phosphor-icons/react';
import { rowMinHeightClass } from '@/lib/page-row';
import { cn } from '@/lib/utils';

/**
 * „Anrufe“ in „Einstellungen“: the voice agents speak with where you call them or bring them into
 * a call – everyone in that call hears it. A speaker, and a mood only where that speaker has
 * several; none picked, the automatic one shows. Each change keeps the voice at once and reads its
 * sample (the one before stops); „Anhören“ reads it again.
 */
export function CallVoiceSection({ onNotify }: { onNotify: ShowToast }) {
  const voices = useCallVoice();
  const pick = usePickCallVoice();
  const sample = useSample(onNotify);

  const list = voices.data?.voices;
  const speakers = useMemo(() => voiceChoices(list ?? []), [list]);
  const picked = pick.isPending ? pick.variables : (voices.data?.picked ?? null);
  const current = picked ?? voices.data?.automatic ?? '';
  const place = placeOf(speakers, current);
  const speaker = place?.speaker;

  const choose = (next: string) => {
    if (next === current) return;
    sample.play(next);
    pick.mutate(next, { onError: (error) => onNotify(error.message, 'danger') });
  };

  let rows;
  if (voices.isError) rows = <FieldError className="px-2">{voices.error.message}</FieldError>;
  else if (voices.data && speakers.length === 0)
    rows = (
      <p className={cn('flex items-center px-2 text-sm text-muted-foreground', rowMinHeightClass)}>
        Stimmen zum Aussuchen gibt es hier nicht – der Browser liest die Antworten vor.
      </p>
    );
  else {
    rows = (
      <>
        <SettingRow label="Stimme der Agenten" wrap>
          <Button
            variant="ghost"
            isPending={sample.loading}
            isDisabled={!current}
            onPress={() => {
              if (sample.playing) sample.stop();
              else if (current) sample.play(current);
            }}
          >
            {sample.loading ? (
              <Spinner data-icon="inline-start" />
            ) : sample.playing ? (
              <SquareIcon data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            {sample.playing ? 'Stopp' : 'Anhören'}
          </Button>
          {/* One speaker alone (the usual: the one German preset) is no choice: said, not offered. */}
          {speakers.length === 1 ? (
            <SettingValue>{speakerLabel(speakers[0]!)}</SettingValue>
          ) : (
            speakers.length > 1 && (
              <SettingSelect
                label="Stimme der Agenten"
                options={speakers.map((each) => ({ value: each.key, label: speakerLabel(each) }))}
                value={speaker?.key ?? ''}
                onChange={(key) => {
                  const next = speakers.find((each) => each.key === key);
                  if (next) choose(sameMood(next, place?.mood ?? null).id);
                }}
              />
            )
          )}
        </SettingRow>
        {speaker && speaker.moods.length > 1 && (
          <SettingRow label="Stimmung">
            <SettingSelect
              label="Stimmung"
              options={speaker.moods.map((each) => ({
                value: each.id,
                label: moodLabel(each.mood),
              }))}
              value={current}
              onChange={choose}
            />
          </SettingRow>
        )}
      </>
    );
  }

  return (
    <SettingGroup id="anrufe" title="Anrufe">
      {rows}
    </SettingGroup>
  );
}

const speakerLabel = ({ name, gender }: ReturnType<typeof voiceChoices>[number]) =>
  [name, genderLabel(gender)].filter(Boolean).join(' | ');

/** Reads a voice's sample – one at a time; each fetched once while the settings are open. */
function useSample(onNotify: ShowToast) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const urls = useRef(new Map<string, string>());
  const asked = useRef(0);
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');

  useEffect(() => {
    const made = urls.current;
    return () => {
      // A sample still on its way is not read out on the page one went on to.
      asked.current += 1;
      audio.current?.pause();
      for (const url of made.values()) URL.revokeObjectURL(url);
      made.clear();
    };
  }, []);

  const stop = () => {
    asked.current += 1;
    audio.current?.pause();
    setState('idle');
  };

  const play = async (voice: string) => {
    stop();
    const ask = asked.current;
    let url = urls.current.get(voice);
    if (!url) {
      setState('loading');
      try {
        url = URL.createObjectURL(await callVoiceSample(voice));
      } catch (error) {
        if (ask === asked.current) {
          setState('idle');
          onNotify(error instanceof Error ? error.message : 'Die Hörprobe kam nicht.', 'danger');
        }
        return;
      }
      urls.current.set(voice, url);
    }
    if (ask !== asked.current) return;
    const player = (audio.current ??= new Audio());
    player.onended = () => setState('idle');
    player.src = url;
    setState('playing');
    player.play().catch(() => setState('idle'));
  };

  return {
    play: (voice: string) => void play(voice),
    stop,
    loading: state === 'loading',
    playing: state === 'playing',
  };
}
