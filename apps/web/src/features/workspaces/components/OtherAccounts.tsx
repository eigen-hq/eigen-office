import { useMe, useOtherAccounts } from '@/lib/api';
import { useAccountSwitch } from '../hooks/useAccountSwitch';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { UserAvatar } from '@/components/user-avatar';

/**
 * Where the account in use gets no further (no access, an invitation for someone else): the other
 * accounts signed in on this browser, each a button that switches to it and opens `to` again.
 * Nothing with only one account signed in. `only`: just the account with this address.
 */
export function OtherAccounts({
  to,
  label = (email) => `Als ${email} öffnen`,
  only,
}: {
  to: string;
  label?: (email: string) => string;
  only?: string | null;
}) {
  const signedIn = Boolean(useMe().data?.user);
  const others = useOtherAccounts(signedIn).data ?? [];
  const accounts = useAccountSwitch();
  const shown = only
    ? others.filter((other) => other.user.email.toLowerCase() === only.toLowerCase())
    : others;
  if (shown.length === 0) return null;
  return (
    <div className="flex w-full flex-col gap-2">
      {shown.map((other) => (
        <Button
          key={other.user.id}
          variant="outline"
          size="lg"
          isDisabled={accounts.busy}
          onPress={() => accounts.switchTo(other.user.id, to)}
          className="w-full"
        >
          <UserAvatar author={{ ...other.user, type: 'owner' }} size={20} nativeTitle={false} />
          <span className="min-w-0 truncate">{label(other.user.email)}</span>
        </Button>
      ))}
      {accounts.error && <FieldError className="text-xs">{accounts.error}</FieldError>}
    </div>
  );
}
