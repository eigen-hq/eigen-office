import type { LoginError } from '@slider/shared';
import { Icon } from '@/components/icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { loginErrorCopy } from '../lib/return-to';

export function LoginErrorBanner({ code }: { code: LoginError }) {
  const copy = loginErrorCopy(code);
  return (
    <Alert role="alert" variant="destructive">
      <Icon name="error" />
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.message}</AlertDescription>
    </Alert>
  );
}
