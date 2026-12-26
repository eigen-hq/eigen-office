// ── Integrations ─────────────────────────────────────────────────────────

/*
 * The services Office works with: the AI's models, speech to text and pictures generated. Their
 * keys are the platform's (in dev the server's `.env`) – nobody stores one in Office; they are
 * kept sealed and never sent to a browser.
 */

/**
 * `speech`: recordings (memos) to text – a self-hosted Whisper does; `voice`: speaking to the AI,
 * live while the person speaks – a fast service's key (Mistral, …); without one, `speech`'s;
 * `live`: the words shown as they are spoken, streamed to a realtime model (Mistral's) – only
 * shown, what is said still goes through `voice`.
 */
export type IntegrationKind = 'ai' | 'speech' | 'voice' | 'live' | 'images';

/** The kinds that turn speech into text – the same services and models. */
export const isSpeechKind = (kind: IntegrationKind): kind is 'speech' | 'voice' =>
  kind === 'speech' || kind === 'voice';

/**
 * Who runs the AI: Anthropic, OpenAI, Google (Gemini), Mistral, Aleph Alpha, the European clouds
 * (Scaleway, T-Systems – both speaking OpenAI's API) – or any service
 * that speaks OpenAI's API at an address of its own (OpenRouter, Azure, Ollama, …).
 */
type AiProvider =
  | 'anthropic'
  | 'openai'
  | 'gemini'
  | 'mistral'
  | 'aleph-alpha'
  | 'scaleway'
  | 't-systems'
  | 'custom';

/**
 * Speech to text hosted by the customer (any Whisper speaking OpenAI's API): its
 * address and model, a key only where it asks for one – the recordings stay in-house:
 * `SPEECH_URL` in the server's environment.
 */
export const SERVER_PROVIDER = 'self-hosted';

/** Who turns speech into text – all through OpenAI's `/audio/transcriptions`. */
type SpeechProvider = typeof SERVER_PROVIDER | 'openai' | 'mistral' | 'scaleway' | 'custom';

/**
 * Who generates pictures: Black Forest Labs (FLUX, its own API) – the others through OpenAI's
 * `/images/generations`.
 */
type ImageProvider = 'black-forest-labs' | 'openai' | 'gemini' | 'custom';

export type IntegrationProvider = AiProvider | SpeechProvider | ImageProvider;
export const PROVIDER_LABELS: Record<IntegrationProvider, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  mistral: 'Mistral AI',
  'aleph-alpha': 'Aleph Alpha',
  scaleway: 'Scaleway',
  't-systems': 'T-Systems',
  'black-forest-labs': 'Black Forest Labs',
  custom: 'OpenAI-kompatibel',
  'self-hosted': 'Selbst gehostet',
};
/**
 * Services at an address that may differ per customer: Aleph Alpha runs on premises too
 * (PhariaAI); Black Forest Labs answers in the EU unless its global address is given. The usual
 * one, where a key names none.
 */
export const PROVIDER_BASE_URLS: Partial<Record<IntegrationProvider, string>> = {
  'aleph-alpha': 'https://api.aleph-alpha.com',
  'black-forest-labs': 'https://api.eu.bfl.ai/v1',
};

/**
 * The AI's quick requests – what is said in the voice mode turned into comments and plain
 * changes, plain changes asked in a comment, a long thread's summary – run on a fast model of
 * the same key: an Anthropic key on Haiku unless another is set, any other on its own model.
 */
export const QUICK_ANTHROPIC_MODEL = 'claude-haiku-5-5';

/** The model quick requests run on where none is set for them (`quickModel` `null`). */
export const defaultQuickModel = (provider: IntegrationProvider, model: string): string =>
  provider === 'anthropic' ? QUICK_ANTHROPIC_MODEL : model;

/** The values of a workspace's `call_model` (a call's agent once thought on it); nothing reads it. */
export const CALL_MODELS = ['review', 'create', 'quick'] as const;
export type CallModel = (typeof CALL_MODELS)[number];

/** A voice an agent may speak with in calls – a preset of the live key's service or its own. */
export interface CallVoice {
  id: string;
  name: string;
  /** As the service names it: `de`, `en_us`, `fr_fr`. */
  language: string | null;
  gender: 'female' | 'male' | null;
}
