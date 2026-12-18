import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { callVoiceSample, useCallVoice, usePickCallVoice } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Icon } from '@/components/icon';
import {
  genderLabel,
  moodLabel,
  placeOf,
  sameMood,
  voiceChoices,
  voiceName,
} from '../call-voice-choices';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FieldError } from '@/components/ui/field';
import { type ShowToast } from '@/components/ui/sonner';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';

/**
 * „Anrufe“ in `/einstellungen`: the voice agents speak with where you call them or bring them into
 * a call – everyone in that call hears it. First the language (German first), then a speaker in
 * it, and a mood only where that speaker has several; none picked, the first German one shows.
 * Each change keeps the voice at once and reads its sample (the one before stops); „Anhören“
 * reads it again. The sample is German like the agent in a call – the others with their accent.
 */
export function CallVoiceSection({ onNotify }: { onNotify: ShowToast }) {
  const voices = useCallVoice();
  const pick = usePickCallVoice();
  const sample = useSample(onNotify);
  const languageId = useId();
  const voiceId = useId();
  const moodId = useId();

  const list = voices.data?.voices;
  const languages = useMemo(() => voiceChoices(list ?? []), [list]);
  const picked = pick.isPending ? pick.variables : (voices.data?.picked ?? null);
  const current = picked ?? voices.data?.automatic ?? '';
  const place = placeOf(languages, current);
  const language = place?.language ?? languages[0];
  const speaker = place?.speaker;

  const choose = (next: string) => {
    if (next === current) return;
    sample.play(next);
    const shown = placeOf(languages, next);
    pick.mutate(next, {
      onSuccess: () => onNotify(`Stimme: ${shown ? voiceName(shown.speaker, shown.mood) : next}`),
      onError: (error) => onNotify(error.message, 'danger'),
    });
  };

  let rows;
  if (voices.isError) rows = <FieldError>{voices.error.message}</FieldError>;
  else if (voices.data && languages.length === 0)
    rows = (
      <p className="flex gap-1.5 text-xs text-fg-subtle">
        <Icon name="info" size={14} className="mt-px shrink-0" />
        Stimmen gibt es mit einem Mistral-Key für Live-Mitschrift in einem deiner Workspaces. Ohne
        ihn liest der Browser die Antworten vor.
      </p>
    );
  else {
    const loading = <SelectItem id="">Wird geladen …</SelectItem>;
    const speakers = (language?.speakers ?? []).map((each) => ({
      value: each.key,
      label: [each.name, genderLabel(each.gender)].filter(Boolean).join(' | '),
    }));
    // One column: the voice's field and its button (12 + 0.5 + 7 rem) as wide as the others.
    rows = (
      <div className="flex flex-col divide-y divide-hairline">
        <Row
          id={languageId}
          className="pb-3"
          label="Sprache"
          hint="Im Anruf sprechen alle Deutsch – mit ihrem Akzent."
        >
          <Select
            aria-labelledby={languageId}
            className="min-w-0 sm:w-[19.5rem]"
            isDisabled={!voices.data}
            value={language?.key ?? ''}
            onChange={(key) => {
              const next = languages.find((each) => each.key === key)?.speakers[0];
              if (next) choose(sameMood(next, place?.mood ?? null).id);
            }}
          >
            <SelectTrigger size="lg">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {language
                  ? languages.map((each) => (
                      <SelectItem key={each.key} id={each.key}>
                        {each.label}
                      </SelectItem>
                    ))
                  : loading}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Row>
        <Row
          id={voiceId}
          className={speaker && speaker.moods.length > 1 ? 'py-3' : 'pt-3'}
          label="Stimme"
          hint="Gilt ab dem nächsten Anruf."
        >
          <div className="flex min-w-0 items-center gap-2">
            <Select
              aria-labelledby={voiceId}
              className="min-w-0 sm:w-48"
              isDisabled={!voices.data}
              value={voices.data ? (speaker?.key ?? current) : ''}
              onChange={(key) => {
                const next = language?.speakers.find((each) => each.key === key);
                if (next) choose(sameMood(next, place?.mood ?? null).id);
              }}
            >
              <SelectTrigger size="lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {!voices.data ? (
                    loading
                  ) : (
                    <>
                      {/* A voice picked before that is offered no more stays shown until another is. */}
                      {!speaker && current && <SelectItem id={current}>{current}</SelectItem>}
                      {speakers.map((option) => (
                        <SelectItem key={option.value} id={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </>
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              isPending={sample.loading}
              isDisabled={!current}
              onPress={() => {
                if (sample.playing) sample.stop();
                else if (current) sample.play(current);
              }}
              size="lg"
              className="w-28 shrink-0"
            >
              {sample.loading ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Icon name={sample.playing ? 'stop' : 'playArrow'} data-icon="inline-start" />
              )}
              {sample.playing ? 'Stopp' : 'Anhören'}
            </Button>
          </div>
        </Row>
        {speaker && speaker.moods.length > 1 && (
          <Row
            id={moodId}
            className="pt-3"
            label="Stimmung"
            hint="Dieselbe Stimme, anders gestimmt."
          >
            <Select
              aria-labelledby={moodId}
              className="min-w-0 sm:w-[19.5rem]"
              value={current}
              onChange={(key) => choose(key as typeof current)}
            >
              <SelectTrigger size="lg">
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
          </Row>
        )}
      </div>
    );
  }

  return (
    <Card id="anrufe" role="region" aria-label="Anrufe" className="scroll-mt-4">
      <CardHeader>
        <CardTitle role="heading" aria-level={2} className="flex items-center gap-2">
          <Icon name="call" size={20} className="text-muted-foreground" />
          Anrufe
        </CardTitle>
        <CardDescription>
          Wenn du einen Agent anrufst oder in einen Anruf holst, spricht er mit deiner Stimme – für
          alle im Anruf.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-(--card-spacing)">{rows}</CardContent>
    </Card>
  );
}

/** A settings row: its name and a quiet line under it, the control at the right. */
function Row({
  id,
  label,
  hint,
  className,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      <span id={id} className="text-sm text-fg">
        {label}
        <span className="block text-xs text-fg-subtle">{hint}</span>
      </span>
      {children}
    </div>
  );
}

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
