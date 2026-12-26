import { describe, expect, it } from 'vitest';
import { openingView } from './view-choice';

const CLOUD = ['list', 'tiles', 'columns'] as const;
const AREAS = ['folders', 'people'] as const;

describe('openingView', () => {
  it('opens as last there on auto, else always as the setting’s rows or tiles', () => {
    // Automatisch: the page's own last, then what it inherits, then its own default.
    expect(openingView(CLOUD, 'list', 'auto', ['columns', 'tiles'])).toBe('columns');
    expect(openingView(CLOUD, 'list', 'auto', [null, 'tiles'])).toBe('tiles');
    expect(openingView(CLOUD, 'list', 'auto', ['bogus', null])).toBe('list');
    expect(openingView(CLOUD, 'tiles', 'auto', [null])).toBe('tiles');
    // Liste / Kacheln: whatever was last.
    expect(openingView(CLOUD, 'list', 'tiles', ['columns'])).toBe('tiles');
    expect(openingView(CLOUD, 'tiles', 'list', ['tiles'])).toBe('list');
    // A page without rows and tiles keeps its own default.
    expect(openingView(AREAS, 'folders', 'tiles', ['people'])).toBe('folders');
  });
});
