import { useContext, type ComponentProps } from 'react';
import { RootMenuTriggerStateContext, type PressEvent } from 'react-aria-components';
import { DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu';

/** The chevron's end of the row (px): a finger, which cannot hover, opens the sub menu there. */
const CHEVRON = 40;

/** ↵, Space or a screen reader. */
const byKey = (type: PressEvent['pointerType']) => type === 'keyboard' || type === 'virtual';

/**
 * A row with a sub menu that can be picked itself (an area with Unterbereiche): a click or ↵ picks
 * it, the pointer over it or → opens what lies under it. React Aria's row only opens, on a press too –
 * ours comes after and closes the menu again.
 */
export function PickSubTrigger({
  onPick,
  trigger: Trigger = DropdownMenuSubTrigger,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuSubTrigger>, 'onPress' | 'onPressStart'> & {
  onPick: () => void;
  /** The context menu's row, in one. */
  trigger?: typeof DropdownMenuSubTrigger;
}) {
  const menu = useContext(RootMenuTriggerStateContext);
  const pick = () => {
    onPick();
    menu?.close();
  };
  return (
    <Trigger
      {...props}
      // By key at the start: React Aria then moves the focus into the sub menu, and no press follows.
      onPressStart={({ pointerType }: PressEvent) => {
        if (byKey(pointerType)) pick();
      }}
      onPress={({ pointerType, target, x }: PressEvent) => {
        if (byKey(pointerType)) return;
        if (pointerType === 'touch' && x > target.clientWidth - CHEVRON) return;
        pick();
      }}
    />
  );
}
