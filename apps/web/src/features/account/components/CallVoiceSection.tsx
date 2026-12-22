import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { callVoiceSample, useCallVoice, usePickCallVoice } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { genderLabel, moodLabel, placeOf, sameMood, voiceChoices } from '../call-voice-choices';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { SettingGroup, SettingRow, SettingValue } from '@/components/setting-rows';
import { type ShowToast } from '@/lib/toast';
import { InfoIcon, PlayIcon, SquareIcon } from '@phosphor-icons/react';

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
  const voiceId = useId();
  const moodId = useId();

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
  if (voices.isError) rows = <FieldError>{voices.error.message}</FieldError>;
  else if (voices.data && speakers.length === 0)
    rows = (
      <p className="flex min-h-8 items-center gap-2 text-sm text-muted-foreground">
        <InfoIcon className="size-4 shrink-0" />
        Stimmen zum Aussuchen gibt es hier nicht – der Browser liest die Antworten vor.
      </p>
    );
  else {
    rows = (
      <>
        <SettingRow labelId={voiceId} label="Stimme der Agenten">
          <div className="flex min-w-0 items-center gap-2">
            {/* One speaker alone (the usual: the one German preset) is no choice: said, not offered. */}
            {speakers.length === 1 ? (
              <SettingValue>{speakerLabel(speakers[0]!)}</SettingValue>
            ) : (
              <Select
                aria-labelledby={voiceId}
                className="min-w-0"
                isDisabled={!voices.data}
                value={speaker?.key ?? ''}
                onChange={(key) => {
                  const next = speakers.find((each) => each.key === key);
                  if (next) choose(sameMood(next, place?.mood ?? null).id);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {voices.data ? (
                      speakers.map((each) => (
                        <SelectItem key={each.key} id={each.key}>
                          {speakerLabel(each)}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem id="">Wird geladen …</SelectItem>
                    )}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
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
          </div>
        </SettingRow>
        {speaker && speaker.moods.length > 1 && (
          <SettingRow labelId={moodId} label="Stimmung">
            <Select
              aria-labelledby={moodId}
              className="min-w-0"
              value={current}
              onChange={(key) => choose(key as typeof current)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {speaker.moods.map((each) => (
                    <SelectItem key={each.id} id={each.id}>
                      {moodLabel(each.mood)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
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
