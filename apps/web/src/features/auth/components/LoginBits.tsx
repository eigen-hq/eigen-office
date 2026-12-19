import type { LoginError } from '@slider/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { loginErrorCopy } from '../lib/return-to';
import { IconAlertCircle } from '@tabler/icons-react';

export function LoginErrorBanner({ code }: { code: LoginError }) {
  const copy = loginErrorCopy(code);
  return (
    <Alert role="alert" variant="destructive">
      <IconAlertCircle />
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.message}</AlertDescription>
    </Alert>
  );
}
