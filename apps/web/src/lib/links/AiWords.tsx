import type { ReactNode } from 'react';
import { LinkPreviewScope, useLinkScope } from './preview';

/**
 * Around text an AI wrote (`ai`): its addresses stay plain links. A preview asks the address as
 * soon as it is on screen – words the AI read in a mail or a file could make it write one that
 * carries what it knows to someone outside.
 */
export function AiWords({ ai = true, children }: { ai?: boolean; children: ReactNode }) {
  const scope = useLinkScope();
  return <LinkPreviewScope value={ai ? null : scope}>{children}</LinkPreviewScope>;
}
