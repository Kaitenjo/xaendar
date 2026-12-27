// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _getComponentRuntime, _setComponentRuntime } from '../component-runtime/component-runtime.util';
import { _stringifyState } from '../state-serialization/state-serialization.util';
import { _readPageTransferEntries, _readPageTransferState, getTransferState } from './transfer-state.util';

/**
 * Writes a transfer state into the page, as the server writes it.
 *
 * @param state - The transfer state.
 * @returns The script holding it.
 */
function writeState(state: Record<string, unknown>): HTMLScriptElement {
  const script = document.createElement('script');
  script.type = 'application/json';
  script.setAttribute('data-xd-state', '');
  script.textContent = _stringifyState(state, 'state');
  document.body.appendChild(script);
  return script;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('getTransferState()', () => {
  it('reads the transfer state through the runtime in use', () => {
    const runtime = _getComponentRuntime();
    const read = vi.fn(() => 'server');
    const previous = _setComponentRuntime({ ...runtime, getTransferState: read });

    try {
      expect(getTransferState<string>('product')).toBe('server');
      expect(read).toHaveBeenCalledWith('product');
    } finally {
      _setComponentRuntime(previous);
    }
  });

  it('reads in the browser the transfer state the server wrote into the page', () => {
    writeState({ product: { id: 42, since: new Date(0) } });

    expect(getTransferState('product')).toEqual({ id: 42, since: new Date(0) });
  });
});

describe('_readPageTransferState()', () => {
  it('has no value when the page holds no transfer state, or none holds the key', () => {
    expect(_readPageTransferState('product')).toBeUndefined();

    writeState({ user: 'Ada' });
    const ignored = document.createElement('script');
    ignored.setAttribute('data-xd-state', '');
    ignored.textContent = 'not json';
    document.body.appendChild(ignored);

    expect(_readPageTransferState('product')).toBeUndefined();
  });

  it('gives the value of the first transfer state holding the key, an undefined one included', () => {
    writeState({ user: undefined });
    writeState({ user: 'Grace', product: 42 });

    expect(_readPageTransferState('user')).toBeUndefined();
    expect(_readPageTransferState('product')).toBe(42);
  });

  it('reads each transfer state once, returning the same value at every read', () => {
    const script = writeState({ product: { id: 42 } });
    const first = _readPageTransferState('product');
    script.textContent = _stringifyState({ product: { id: 43 } }, 'state');

    expect(_readPageTransferState('product')).toBe(first);
  });

  it('has no value outside a browser', () => {
    writeState({ product: 42 });
    vi.stubGlobal('document', undefined);

    expect(_readPageTransferState('product')).toBeUndefined();
  });
});

describe('_readPageTransferEntries()', () => {
  it('reads an entry from the first transfer state whose value holds it, every root writing the same key, leaving it there', () => {
    writeState({ 'xaendar.resource': { header: ['menu'] } });
    writeState({ 'xaendar.resource': { 'product:42': ['chair'] } });

    expect(_readPageTransferEntries('xaendar.resource').get('product:42')).toEqual(['chair']);
    expect(_readPageTransferEntries('xaendar.resource').get('product:42')).toEqual(['chair']);
    expect(_readPageTransferEntries('xaendar.resource').get('header')).toEqual(['menu']);
    expect(_readPageTransferEntries('xaendar.resource').get('footer')).toBeUndefined();
    expect(_readPageTransferEntries('other').get('header')).toBeUndefined();
  });

  it('reads from the scripts of a streamed page the value coming after its empty entry, and null for one which never comes', () => {
    writeState({ 'xaendar.resource': { user: [], posts: [], tags: [] } });
    expect(_readPageTransferEntries('xaendar.resource').get('user')).toEqual([]);

    writeState({ 'xaendar.resource': { user: ['Ada'], posts: [] } });
    writeState({ 'xaendar.resource': { user: ['Bob'], tags: null } });
    expect(_readPageTransferEntries('xaendar.resource').get('user')).toEqual(['Ada']);
    expect(_readPageTransferEntries('xaendar.resource').get('posts')).toEqual([]);
    expect(_readPageTransferEntries('xaendar.resource').get('tags')).toBeNull();
  });

  it('reads each script once while a page streams its parts, and another page from its start', () => {
    const page = [writeState({ 'xaendar.resource': { user: [] } }), writeState({ theme: 'dark' })];
    const entries = _readPageTransferEntries('xaendar.resource');
    page.push(writeState({ 'xaendar.resource': { user: ['Ada'] } }));

    expect(_readPageTransferEntries('xaendar.resource')).toBe(entries);
    expect(Array.from(entries)).toEqual([['user', ['Ada']]]);

    page.forEach(script => script.remove());
    writeState({ 'xaendar.resource': { posts: ['one'] } });
    expect(Array.from(_readPageTransferEntries('xaendar.resource'))).toEqual([['posts', ['one']]]);
  });

  it('reads nothing outside a browser', () => {
    writeState({ 'xaendar.resource': { header: ['menu'] } });
    vi.stubGlobal('document', undefined);

    expect(_readPageTransferEntries('xaendar.resource').get('header')).toBeUndefined();
  });
});
