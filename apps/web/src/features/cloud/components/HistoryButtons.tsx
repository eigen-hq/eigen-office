import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { historySteps } from '@/lib/history';

/**
 * „Zurück“ and „Vor“ on the way one came, as the browser's – at the start of every page's path row
 * (`CloudPage`), so always at the same spot, the side bar folded or not. The path beside leads up,
 * these to where one was. Not on a phone: there `PageBack` stands and the phone has its own gesture.
 */
export function HistoryButtons() {
  const navigate = useNavigate();
  // Drawn anew with every step.
  useLocation();
  const { back, forward } = historySteps();
  return (
    <div role="group" aria-label="Verlauf" className="flex shrink-0">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zurück"
        title="Zurück"
        isDisabled={!back}
        onPress={() => void navigate(-1)}
      >
        <CaretLeftIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Vor"
        title="Vor"
        isDisabled={!forward}
        onPress={() => void navigate(1)}
      >
        <CaretRightIcon />
      </Button>
    </div>
  );
}
