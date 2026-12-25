import type { VoiceLive } from '@slider/shared';
import type { AppDeps } from '../deps';
import { ApiError } from '../http/errors';
import {
  liveTranscriptionToken,
  providerName,
  refusesKey,
  transcribe,
  type AiConnection,
} from './ai-providers';
import {
  markKeyRefused,
  workspaceLiveConnection,
  workspaceVoiceConnection,
} from './integration-keys';

/*
 * Speech to text of a workspace (calls): a token for its live stream, and a piece's text.
 */

/** Pieces transcribed at once per session (they come one after another anyway). */
const TRANSCRIBE_TIMEOUT_MS = 90_000;
/** The words speech recognition is told to expect, at most this long. */
const MAX_PROMPT_CHARS = 600;
/** Words the live stream is told to listen for, at most (Mistral's limit). */
const MAX_LIVE_TERMS = 100;

/** A token for a workspace's live stream, told the words to listen for. */
export async function liveTokenFor(
  deps: AppDeps,
  workspaceId: string,
  words: readonly string[],
): Promise<VoiceLive> {
  const live = await workspaceLiveConnection(deps, workspaceId, 'calls', 'agents');
  if (!live || live.connection.provider !== 'mistral') return null;
  const terms = [
    ...new Set(
      words
        .map((term) => term.replace(/\s+/g, ' ').trim())
        .filter((term) => term && term.length <= 100),
    ),
  ].slice(0, MAX_LIVE_TERMS);
  try {
    const token = await liveTranscriptionToken(deps, live.connection);
    return { provider: 'mistral', ...token, terms };
  } catch (error) {
    if (refusesKey(error)) {
      await markKeyRefused(deps, live.keyId, 'Der Dienst hat den Key abgelehnt.');
    }
    deps.log.warn('Voice: no live transcription token', error);
    return null;
  }
}

/**
 * A piece's text by a workspace's speech to text, told the words to expect: the kind of words
 * (`vocabulary`), the names in front, what was said just before.
 */
export async function transcribePiece(
  deps: AppDeps,
  workspaceId: string,
  piece: { seq: number; audio: Uint8Array },
  words: { vocabulary: readonly string[]; names: readonly string[]; before?: string },
  heardBy: (service: string) => void,
): Promise<string> {
  const speech = await workspaceVoiceConnection(deps, workspaceId, 'calls', 'agents');
  if (!speech.connection) throw new ApiError(409, 'speech_not_configured', speech.error);
  heardBy(providerName(speech.connection));
  const prompt = [
    `${words.vocabulary.join(', ')}.`,
    ...words.names,
    words.before ? words.before.slice(-200) : '',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, MAX_PROMPT_CHARS);
  try {
    return await transcribe(
      deps,
      speech.connection,
      { bytes: piece.audio, name: `speech-${piece.seq}.wav`, type: 'audio/wav' },
      {
        prompt,
        terms: [...words.vocabulary, ...words.names],
        signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
        feature: 'voice',
      },
    );
  } catch (error) {
    if (refusesKey(error)) {
      await markKeyRefused(deps, speech.keyId, 'Der Dienst hat den Key abgelehnt.');
    }
    throw new SpeechProblem(error, speech.connection);
  }
}

/** Speech to text failed: said so, with the service's name. */
export class SpeechProblem extends Error {
  constructor(
    override readonly cause: unknown,
    readonly connection: AiConnection,
  ) {
    super('speech to text failed');
  }
}
