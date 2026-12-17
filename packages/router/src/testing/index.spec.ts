// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { FakeNavigation, installFakeNavigation } from './index';

afterEach(() => {
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('installFakeNavigation', () => {
  it('installs a fake on the URL of the document, removed once disposed', () => {
    const navigation = installFakeNavigation();
    expect(navigation).toBeInstanceOf(FakeNavigation);
    expect((globalThis as { navigation?: unknown }).navigation).toBe(navigation);
    expect(navigation.currentEntry.url).toBe(location.href);
    navigation[Symbol.dispose]();
    expect('navigation' in globalThis).toBe(false);
  });

  it('starts on the URL and the state given, and puts back the navigation there was', () => {
    const before = { previous: true };
    (globalThis as { navigation?: unknown }).navigation = before;
    {
      using navigation = installFakeNavigation('http://localhost/users/1', 'kept');
      expect(navigation.currentEntry.url).toBe('http://localhost/users/1');
      expect(navigation.currentEntry.getState()).toBe('kept');
    }
    expect((globalThis as { navigation?: unknown }).navigation).toBe(before);
  });

  it('leaves alone a navigation installed after it', () => {
    const navigation = installFakeNavigation();
    const later = installFakeNavigation();
    navigation[Symbol.dispose]();
    expect((globalThis as { navigation?: unknown }).navigation).toBe(later);
  });
});
