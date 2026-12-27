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

  it('gives its entries and moves back as the Navigation API does', async () => {
    using navigation = installFakeNavigation('https://example.com/', 'first');
    expect(navigation.canGoBack).toBe(false);
    await expect(navigation.back().finished).rejects.toThrow(DOMException);

    await navigation.navigate('https://example.com/next').finished;
    expect(navigation.canGoBack).toBe(true);
    expect(navigation.entries().map(entry => [entry.url, entry.index, entry.getState()])).toEqual([['https://example.com/', 0, 'first'], ['https://example.com/next', 1, undefined]]);

    await navigation.back().finished;
    expect(navigation.currentEntry.index).toBe(0);
  });

  it('tells what a navigation comes from and changes the state of an entry, as the browser does', async () => {
    using navigation = installFakeNavigation('https://example.com/a');
    const told: unknown[][] = [];
    navigation.addEventListener('navigate', event => {
      const { destination, sourceElement } = event as NavigateEvent;
      told.push([destination.sameDocument, sourceElement]);
    });
    await navigation.navigate('https://example.com/b').finished;
    await navigation.navigate('https://example.com/b#c').finished;
    await navigation.back().finished;
    const sourceElement = document.createElement('a');
    await navigation.dispatch('https://example.com/b', { navigationType: 'push', sameDocument: true, sourceElement }).finished;
    expect(told).toEqual([[false, null], [true, null], [true, null], [true, sourceElement]]);

    navigation.updateCurrentEntry({ state: 1 });
    expect(navigation.currentEntry.getState()).toBe(1);
  });

  it('refuses every key to `traverseTo` in the task preventing a move, as Chromium does', async () => {
    using navigation = installFakeNavigation('https://example.com/');
    await navigation.navigate('https://example.com/next').finished;
    const { key } = navigation.entries()[0];
    navigation.addEventListener('navigate', event => event.preventDefault(), { once: true });
    await expect(navigation.back().finished).rejects.toThrow('Prevented');
    await expect(navigation.traverseTo(key).finished).rejects.toThrow('No entry has the key');
    await new Promise(resolve => setTimeout(resolve));
    await navigation.traverseTo(key).finished;
    expect(navigation.currentEntry.index).toBe(0);
  });
});
