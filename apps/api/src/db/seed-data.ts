import type { AccentColor } from '@slider/shared';

interface PersonSeed {
  name: string;
  email: string;
  color: AccentColor;
}

/** The demo colleagues `seed-people.ts` and `seed-todos.ts` share. */
export const PEOPLE: Record<'lena' | 'max' | 'anna', PersonSeed> = {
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
};
