import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileRoutes } from '../../models/route-record/route-record.model';
import { readTransfer, toTransfer, TRANSFER_KEY } from './server-transfer.utils';

const Page = class { } as unknown as CustomElementConstructor;
const ROOTS = compileRoutes([
  { path: '', component: Page },
  { path: 'admin', component: Page, children: [{ path: 'logs', component: Page }, { path: 'users', component: Page }] }
]);
const [, ADMIN] = ROOTS;
const [, USERS] = ADMIN.children;

/**
 * A document holding the `<script>` elements of the transfer state given.
 *
 * @param texts - The texts of the scripts.
 * @returns The document.
 */
const page = (...texts: string[]) => ({
  querySelectorAll: (selector: string) => {
    expect(selector).toBe('script[type="application/json"][data-xd-state]');
    return texts.map(textContent => ({ textContent }));
  }
}) as unknown as Document;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('toTransfer', () => {
  it('names the records by their indexes and gives the values each one preloaded', () => {
    const preloads = new Map([[USERS, { list: [1, 'a', true, null, { nested: 2.5 }] }]]);

    expect(toTransfer(ROOTS, '/shop/', '/admin/users', '?page=2', [ADMIN, USERS], preloads)).toEqual({
      base: '/shop/',
      path: '/admin/users',
      search: '?page=2',
      records: [1, 1],
      preloads: [null, { list: [1, 'a', true, null, { nested: 2.5 }] }]
    });
    expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, Object.assign(Object.create(null) as object, { a: 1 })]]))?.preloads).toEqual([null, { a: 1 }]);
  });

  it('transfers nothing, with a warning, for values JSON does not read back as they are', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cycle: Record<string, unknown> = {};
    cycle['self'] = cycle;
    const shared = { a: 1 };
    const values = [new Date(0), new Map(), undefined, Number.NaN, Infinity, -0, 1n, () => 1, Symbol('s'), { $ref: 1 }, { [Symbol('s')]: 1 }, cycle, new (class Item { })(), [undefined]];

    for (const value of values) {
      expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, { value }]]))).toBeUndefined();
    }

    expect(warn).toHaveBeenCalledTimes(values.length);
    expect(warn).toHaveBeenCalledWith('@xaendar/router: the values preloaded for /admin/users are not plain JSON (a Date, a Map, undefined, an instance of a class or a key starting with $) or are nested more than 500 levels deep: the browser runs the preloads again');
    expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, { a: shared, b: shared }]]))).toBeDefined();
  });

  it('transfers nothing for values nested too deep to be checked and serialized, however deep', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const nested = (levels: number): Record<string, unknown> => {
      let value: Record<string, unknown> = {};
      for (let i = 1; i < levels; i++) {
        value = { value };
      }

      return value;
    };

    expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, nested(500)]]))).toBeDefined();
    expect(warn).not.toHaveBeenCalled();
    expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, nested(501)]]))).toBeUndefined();
    expect(toTransfer(ROOTS, '/', '/admin/users', '', [ADMIN, USERS], new Map([[USERS, nested(100_000)]]))).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('readTransfer', () => {
  it('reads the first transfer state holding the key', () => {
    const transfer = { base: '/', path: '/', search: '', records: [0], preloads: [null] };

    expect(readTransfer(page('null', '{"other":1}', JSON.stringify({ [TRANSFER_KEY]: transfer }), JSON.stringify({ [TRANSFER_KEY]: 2 })))).toEqual(transfer);
    expect(readTransfer(page('{"other":1}'))).toBeUndefined();
    expect(readTransfer(page())).toBeUndefined();
  });
});
