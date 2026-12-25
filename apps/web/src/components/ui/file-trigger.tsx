import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { FileTrigger as FileTriggerPrimitive } from 'react-aria-components';
import { mergeRefs } from 'react-aria/mergeRefs';
import { usePress } from 'react-aria/usePress';

interface FileTriggerProps {
  /** MIME types or extensions it takes (`image/*`, `.pdf`); none: any file. */
  accept?: readonly string[];
  multiple?: boolean;
  /** A phone opens its camera, the back one, in place of the picker. */
  camera?: boolean;
  /** The files picked – never called with none. The same file can be picked again. */
  onFiles: (files: File[]) => void;
  /** Opens no picker – for a trigger that stays focusable (`aria-disabled`). */
  disabled?: boolean;
  /**
   * The button that opens it (`Button`). None: opened through `ref` – a menu's
   * item or a shortcut, which are gone or not pressable when the files come.
   */
  children?: ReactNode;
  /** Its file input: `ref.current.click()` opens the picker where no press of a button does. */
  ref?: Ref<HTMLInputElement>;
}

/** Takes the press a FileTrigger hands down where no button stands (React Aria warns otherwise). */
function NoButton() {
  usePress({});
  return null;
}

/**
 * React Aria's FileTrigger in shadcn's place – a press of the button inside it opens the
 * system's file picker (its own hidden `<input type="file">`), `onFiles` gets what was picked.
 */
export function FileTrigger({
  accept,
  multiple = false,
  camera = false,
  onFiles,
  disabled = false,
  children,
  ref,
}: FileTriggerProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.disabled = disabled;
  }, [disabled]);
  return (
    <FileTriggerPrimitive
      ref={mergeRefs(input, ref ?? null)}
      acceptedFileTypes={accept}
      allowsMultiple={multiple}
      defaultCamera={camera ? 'environment' : undefined}
      onSelect={(list) => {
        const files = [...(list ?? [])];
        // Opened through `ref`, React Aria does not empty it: the same file again must count too.
        if (input.current) input.current.value = '';
        if (files.length > 0) onFiles(files);
      }}
    >
      {children === undefined || children === null || children === false ? <NoButton /> : children}
    </FileTriggerPrimitive>
  );
}
