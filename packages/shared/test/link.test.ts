import { describe, expect, it } from 'vitest';
import { withoutCredentials } from '../src/link';

describe('withoutCredentials', () => {
  it('shows a stored link without its user name and password, any other text as it is', () => {
    expect(withoutCredentials('https://a:b@cloud.example.com/s/Ab3dEf9GhJkLmNo')).toBe(
      'https://cloud.example.com/s/Ab3dEf9GhJkLmNo',
    );
    expect(withoutCredentials('https://example.com/files/deck.odp')).toBe(
      'https://example.com/files/deck.odp',
    );
    expect(withoutCredentials('not a url')).toBe('not a url');
  });
});
