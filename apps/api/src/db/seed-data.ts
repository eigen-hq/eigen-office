import type { AccentColor } from '@slider/shared';

interface PersonSeed {
  name: string;
  email: string;
  color: AccentColor;
  /** Konto › Profil, some have one, some both, some neither. Numbers kept free for made-up people. */
  phone?: string;
  /** `YYYY-MM-DD`. */
  birthday?: string;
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
    phone: '+49 171 3920012',
    birthday: '1991-04-17',
  },
  max: {
    name: 'Max Kern',
    email: 'max.kern@example.org',
    color: 'violet',
    phone: '+49 30 23125 214',
  },
  anna: {
    name: 'Anna Becker',
    email: 'anna.becker@example.org',
    color: 'yellow',
    phone: '+49 171 3920047',
    birthday: '1988-09-02',
  },
  jonas: {
    name: 'Jonas Richter',
    email: 'jonas.richter@example.org',
    color: 'green',
    birthday: '1994-01-19',
  },
  sophie: {
    name: 'Sophie Hartmann',
    email: 'sophie.hartmann@example.org',
    color: 'cyan',
    phone: '+49 30 23125 381',
  },
  ben: {
    name: 'Ben Albrecht',
    email: 'ben.albrecht@example.org',
    color: 'red',
    phone: '+49 171 3920065',
    birthday: '1985-01-06',
  },
  clara: {
    name: 'Clara Neumann',
    email: 'clara.neumann@example.org',
    color: 'violet',
    birthday: '1979-07-23',
  },
  biene: {
    name: 'Biene Beispiel',
    email: 'biene.beispiel@example.com',
    color: 'green',
    phone: '+49 171 3920088',
  },
  maxMuster: { name: 'Max Muster', email: 'max.muster@example.com', color: 'blue' },
};
