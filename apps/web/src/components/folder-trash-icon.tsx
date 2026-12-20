import { IconBase, type IconProps, type IconWeight } from '@phosphor-icons/react';
import { forwardRef, type ReactElement } from 'react';

/**
 * Phosphor's FolderUser frame without its person: the folder open at its lower right corner,
 * where the badge goes – per weight, so its line is Phosphor's own.
 */
const FRAME: Record<'thin' | 'light' | 'regular' | 'bold', string> = {
  thin: 'M216,76H129.66L101.17,47.51A12,12,0,0,0,92.69,44H40A12,12,0,0,0,28,56V200.61A11.4,11.4,0,0,0,39.38,212h81.18a4,4,0,0,0,0-8H39.38A3.39,3.39,0,0,1,36,200.61V84H216a4,4,0,0,1,4,4v32a4,4,0,0,0,8,0V88A12,12,0,0,0,216,76ZM40,52H92.69a4,4,0,0,1,2.82,1.17L118.34,76H36V56A4,4,0,0,1,40,52Z',
  light:
    'M216,74H130.48L102.59,46.1a13.94,13.94,0,0,0-9.9-4.1H40A14,14,0,0,0,26,56V200.61A13.4,13.4,0,0,0,39.38,214h81.18a6,6,0,0,0,0-12H39.38A1.4,1.4,0,0,1,38,200.61V86H216a2,2,0,0,1,2,2v32a6,6,0,0,0,12,0V88A14,14,0,0,0,216,74ZM40,54H92.69a2,2,0,0,1,1.41.59L113.51,74H38V56A2,2,0,0,1,40,54Z',
  regular:
    'M216,72H131.31L104,44.69A15.86,15.86,0,0,0,92.69,40H40A16,16,0,0,0,24,56V200.61A15.4,15.4,0,0,0,39.38,216h81.18a8,8,0,0,0,0-16H40V88H216v32a8,8,0,0,0,16,0V88A16,16,0,0,0,216,72ZM92.69,56l16,16H40V56Z',
  bold: 'M216,68H133.39l-26-29.29A20,20,0,0,0,92.41,32H40A20,20,0,0,0,20,52V200.61A19.41,19.41,0,0,0,39.38,220h73.18a12,12,0,0,0,0-24H44V92H212v16a12,12,0,0,0,24,0V88A20,20,0,0,0,216,68ZM44,68V56H90.61l10.67,12Z',
};
const STROKE = { thin: 8, light: 12, regular: 16, bold: 24 } as const;

/**
 * A folder with a bin at its corner, drawn as Phosphor's folder-user is (the user, 2026-12-20):
 * the folder's frame left open where the bin stands, the bin in the same line. `IconBase`, so it
 * sizes, colours and weighs as the icons beside it – a Phosphor `Icon` wherever one is asked for.
 */
export const FolderTrashIcon = forwardRef<SVGSVGElement, IconProps>(
  function FolderTrashIcon(props, ref) {
    const weights = new Map<IconWeight, ReactElement>(
      (['thin', 'light', 'regular', 'bold', 'fill', 'duotone'] as const).map((weight) => {
        const line = weight === 'fill' || weight === 'duotone' ? 'regular' : weight;
        return [
          weight,
          <>
            <path d={FRAME[line]} />
            <path
              d="M144,160H240M176,160V152a8,8,0,0,1,8-8h16a8,8,0,0,1,8,8v8M160,160v64a8,8,0,0,0,8,8h48a8,8,0,0,0,8-8V160"
              fill="none"
              stroke="currentColor"
              strokeWidth={STROKE[line]}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>,
        ];
      }),
    );
    return <IconBase ref={ref} {...props} weights={weights} />;
  },
);
