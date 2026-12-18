import {
  composeRenderProps,
  TextField as TextFieldPrimitive,
  type TextFieldProps,
} from 'react-aria-components';

import { cn } from '@/lib/utils';

/**
 * React Aria's TextField in shadcn's field layout: what holds a labelled `Input` (or an
 * `InputGroup`), its `FieldDescription` and `FieldError` – label, description and error are wired
 * to the input by it, and a field in an `Autocomplete` takes its input from it. Usage:
 *   <TextField value onChange isInvalid><Label /><Input /><FieldDescription /><FieldError /></TextField>
 */
function TextField({ className, ...props }: TextFieldProps) {
  return (
    <TextFieldPrimitive
      data-slot="text-field"
      className={composeRenderProps(className, (className) => cn('flex flex-col gap-2', className))}
      {...props}
    />
  );
}

export { TextField };
