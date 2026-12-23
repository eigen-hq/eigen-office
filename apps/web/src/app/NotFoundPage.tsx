import { useNavigate } from 'react-router';
import { APP_START } from '@/lib/app';
import { CenteredMessage } from '@/shell/CenteredMessage';
import { Button } from '@/components/ui/button';

export function Component() {
  const navigate = useNavigate();
  return (
    <CenteredMessage title="Seite nicht gefunden" message="Diese Adresse gibt es nicht (mehr).">
      <Button onPress={() => navigate(APP_START.to)} size="lg">
        {APP_START.label}
      </Button>
    </CenteredMessage>
  );
}
