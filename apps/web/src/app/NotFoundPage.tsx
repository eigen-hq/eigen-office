import { useNavigate } from 'react-router';
import { appBetween, appStart } from '@/lib/apps';
import { CenteredMessage } from '@/shell/CenteredMessage';
import { Button } from '@/components/ui/button';

export function Component() {
  const navigate = useNavigate();
  // No page of any app: the one last open (an unknown address would otherwise count as Slider's).
  const app = appBetween();
  const home = appStart(app);
  return (
    <CenteredMessage
      app={app}
      title="Seite nicht gefunden"
      message="Diese Adresse gibt es nicht (mehr)."
    >
      <Button onPress={() => navigate(home.to)} size="lg">
        {home.label}
      </Button>
    </CenteredMessage>
  );
}
