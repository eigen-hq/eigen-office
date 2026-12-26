import { runInBackground } from '../background-work';
import { aiUsage } from '../db/schema';
import type { AppDeps } from '../deps';
import type { AiMeter } from './ai-providers';

/*
 * What the AI uses: every request to an AI service is written down
 * with its tokens, seconds of audio or pictures as the service's answer tells them – never what
 * was asked or answered, and no money: list prices would only be guesses.
 */

/**
 * Writes down what a workspace's request used, after it answered – in the background, a failure
 * logged and nothing more: the AI's answer never waits for it, nor fails by it.
 */
export function usageMeter(
  deps: Pick<AppDeps, 'db' | 'clock' | 'log' | 'background'>,
  key: { workspaceId: string; keyId: string; instanceKey: boolean; provider: string },
): AiMeter {
  return (report) => {
    const round = (value = 0) => Math.max(0, Math.round(value));
    const row = {
      id: crypto.randomUUID(),
      at: deps.clock.now(),
      workspaceId: key.workspaceId,
      keyId: key.keyId,
      instanceKey: key.instanceKey,
      feature: report.feature,
      provider: key.provider,
      model: report.model,
      inputTokens: round(report.inputTokens),
      outputTokens: round(report.outputTokens),
      cacheReadTokens: round(report.cacheReadTokens),
      cacheWriteTokens: round(report.cacheWriteTokens),
      audioSeconds: Math.max(0, report.audioSeconds ?? 0),
      images: round(report.images),
    };
    runInBackground(deps, async () => {
      try {
        await deps.db.insert(aiUsage).values(row);
      } catch (error) {
        deps.log.warn('AI usage not recorded', error);
      }
    });
  };
}
