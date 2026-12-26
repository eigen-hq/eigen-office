import { useContext, useImperativeHandle, useRef, type ComponentProps, type Ref } from 'react';
import {
  composeRenderProps,
  OverlayTriggerStateContext,
  RootMenuTriggerStateContext,
  type PressEvent,
} from 'react-aria-components';
import { DropdownMenuSubTrigger } from '@/components/ui/dropdown-menu';

type SubMenu = { open: () => void } | null;

/** The row's sub menu: React Aria hands its state only to what stands inside the row. */
function SubMenuState({ ref }: { ref: Ref<SubMenu> }) {
  const state = useContext(OverlayTriggerStateContext);
  useImperativeHandle<SubMenu, SubMenu>(ref, () => state && { open: () => state.open() }, [state]);
  return null;
}

/** ↵, Space or a screen reader. */
const byKey = (type: PressEvent['pointerType']) => type === 'keyboard' || type === 'virtual';

/**
 * A row with a sub menu that can be picked itself (an area with Unterbereiche): a click or ↵ picks
 * it, the pointer over it or → opens what lies under it. A finger or a pen cannot hover: its press on
 * the row's right half opens, on the left half it picks. React Aria's row only opens, on a press
 * too – ours comes after and closes the menu again.
 */
export function PickSubTrigger({
  onPick,
  trigger: Trigger = DropdownMenuSubTrigger,
  children,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuSubTrigger>, 'onPress' | 'onPressStart'> & {
  onPick: () => void;
  /** The context menu's row, in one. */
  trigger?: typeof DropdownMenuSubTrigger;
}) {
  const menu = useContext(RootMenuTriggerStateContext);
  const subMenu = useRef<SubMenu>(null);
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
        if (pointerType !== 'mouse' && x > target.clientWidth / 2) {
          // React Aria opens it for a finger, not for a pen.
          subMenu.current?.open();
          return;
        }
        pick();
      }}
    >
      {composeRenderProps(children, (children) => (
        <>
          {children}
          <SubMenuState ref={subMenu} />
        </>
      ))}
    </Trigger>
  );
}
