import type { LoginError } from '@slider/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { loginErrorCopy } from '../lib/return-to';
import { WarningCircleIcon } from '@phosphor-icons/react';

export function LoginErrorBanner({ code }: { code: LoginError }) {
  const copy = loginErrorCopy(code);
  return (
    <Alert role="alert" variant="destructive">
      <WarningCircleIcon />
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.message}</AlertDescription>
    </Alert>
  );
}
