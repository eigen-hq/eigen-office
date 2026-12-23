/** The words of the signature picked (`SignatureChoice`'s value) – the mailbox's, while none is. */
export function signatureText(
  signatures: readonly { id: string; text: string }[] | undefined,
  value: string | null | undefined,
  mailboxText: string | null,
): string | null {
  if (value === undefined) return mailboxText;
  if (value === null) return null;
  return signatures?.find((one) => one.id === value)?.text || null;
}
