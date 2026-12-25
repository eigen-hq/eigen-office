import type { CallRecord } from '@slider/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api-client';

/** A call that is over: when, how long, who – and, of an older one, what was said and its notes. */

const callRecordKeys = {
  one: (callId: string) => ['call-records', callId] as const,
};

export function useCallRecord(callId: string, enabled = true) {
  return useQuery({
    queryKey: callRecordKeys.one(callId),
    enabled,
    queryFn: () => api.get<CallRecord>(`/calls/${callId}/record`),
  });
}
