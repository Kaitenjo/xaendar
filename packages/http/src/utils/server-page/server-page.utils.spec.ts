import { describe, expect, it } from 'vitest';
import type { ServerPage } from '../../types/server-page.type';
import { pageOf } from './server-page.utils';

describe('pageOf()', () => {
  it('gives the page @xaendar/ssr leaves on its document, none for the one of the browser', () => {
    const page: ServerPage = { base: '/', signal: undefined };
    expect(pageOf({ [Symbol.for('xaendar.page')]: page } as unknown as Node)).toBe(page);
    expect(pageOf({} as Node)).toBeUndefined();
  });
});
