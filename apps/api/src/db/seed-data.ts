import type { AccentColor } from '@slider/shared';

interface PersonSeed {
  name: string;
  email: string;
  color: AccentColor;
}

/** The demo colleagues, for all demo scripts (`seed-*.ts`). */
export const PEOPLE: Record<
  'lena' | 'max' | 'anna' | 'jonas' | 'sophie' | 'ben' | 'clara' | 'biene' | 'maxMuster',
  PersonSeed
> = {
  lena: {
    name: 'Lena Wolf',
    email: 'lena.wolf@example.org',
    color: 'blue',
  },
  max: {
    name: 'Max Kern',
    email: 'max.kern@example.org',
    color: 'violet',
  },
  anna: {
    name: 'Anna Becker',
    email: 'anna.becker@example.org',
    color: 'yellow',
  },
  jonas: { name: 'Jonas Richter', email: 'jonas.richter@example.org', color: 'green' },
  sophie: { name: 'Sophie Hartmann', email: 'sophie.hartmann@example.org', color: 'cyan' },
  ben: { name: 'Ben Albrecht', email: 'ben.albrecht@example.org', color: 'red' },
  clara: { name: 'Clara Neumann', email: 'clara.neumann@example.org', color: 'violet' },
  biene: { name: 'Biene Beispiel', email: 'biene.beispiel@example.com', color: 'green' },
  maxMuster: { name: 'Max Muster', email: 'max.muster@example.com', color: 'blue' },
};
