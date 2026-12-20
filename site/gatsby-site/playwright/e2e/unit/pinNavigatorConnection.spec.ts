import { expect } from '@playwright/test';
import pinNavigatorConnection from '../../../src/utils/pinNavigatorConnection';
import { test } from '../../utils';

// The check Gatsby runs before prefetching a link, copied from
// gatsby/cache-dir/loader.js (doesConnectionSupportPrefetch).
const doesConnectionSupportPrefetch = (navigator: any) => {
  if ('connection' in navigator && typeof navigator.connection !== 'undefined') {
    if ((navigator.connection.effectiveType || '').includes('2g')) {
      return false;
    }
    if (navigator.connection.saveData) {
      return false;
    }
  }
  return true;
};

const navigatorWith = (getConnection: () => any) => {
  const prototype = {};

  Object.defineProperty(prototype, 'connection', { configurable: true, get: getConnection });

  return Object.create(prototype);
};

test.describe('pinNavigatorConnection', () => {
  test('Lets Gatsby prefetch when the browser reports the connection as null', () => {
    const navigator = navigatorWith(() => null);

    expect(() => doesConnectionSupportPrefetch(navigator)).toThrow();

    pinNavigatorConnection(navigator);

    expect(doesConnectionSupportPrefetch(navigator)).toBe(true);
  });

  test('Gives one answer when the browser gives a different one on each read', () => {
    let reads = 0;

    const navigator = navigatorWith(() =>
      reads++ % 2 === 0 ? { effectiveType: '4g' } : undefined
    );

    pinNavigatorConnection(navigator);

    for (let i = 0; i < 4; i++) {
      expect(doesConnectionSupportPrefetch(navigator)).toBe(true);
    }
  });

  test("Keeps the browser's own connection details", () => {
    const connection = { effectiveType: '2g', saveData: false };

    const navigator = navigatorWith(() => connection);

    pinNavigatorConnection(navigator);

    expect(navigator.connection).toBe(connection);

    expect(doesConnectionSupportPrefetch(navigator)).toBe(false);
  });

  test('Leaves a browser without connection details alone', () => {
    const navigator = {};

    pinNavigatorConnection(navigator);

    expect('connection' in navigator).toBe(false);
  });
});
