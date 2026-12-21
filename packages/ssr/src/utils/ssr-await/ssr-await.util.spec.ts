import type { _ScopeLayout } from '@xaendar/core';
import type { ReadonlyResource } from '@xaendar/core/signals';
import { describe, expect, it, vi } from 'vitest';
import type { ServerOutput } from '../../types/server-output.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { _scope } = await import('@xaendar/core');
const { _ssrAwait } = await import('./ssr-await.util');

/**
 * The layout of a scope holding its header alone, whose 5 slots the runtime reserves.
 */
const EMPTY_LAYOUT: _ScopeLayout = { size: 5, nodes: 5 };
const component = { name: 'page' };
const context = _scope(null, EMPTY_LAYOUT, undefined, component as never);

/**
 * A resource in a status, holding a value or an error.
 *
 * @param status - The status.
 * @param value - The value, `undefined` for none.
 * @param error - The error, for the status `error`.
 * @returns The resource.
 */
function resourceOf(status: string, value?: unknown, error?: unknown): ReadonlyResource<unknown> {
  return Object.assign(() => value, {
    status: () => status,
    hasValue: () => value !== undefined,
    error: () => error
  }) as unknown as ReadonlyResource<unknown>;
}

/**
 * Renders an `@await` whose branches write their name, the component, and the error for the `@error`.
 *
 * @param resources - The resources.
 * @param branches - The branches the block declares.
 * @param last - Whether the block is the last node of its parent.
 * @returns The output.
 */
function render(resources: ReadonlyResource<unknown>[], branches: { loading?: boolean, error?: boolean } = { loading: true, error: true }, last?: boolean): ServerOutput {
  const out: ServerOutput = [];
  _ssrAwait(out, context, resources, function (this: unknown, output) {
    output.push(`content of ${(this as typeof component).name}`);
  }, branches.loading ? output => output.push('loading') : null, branches.error ? (output, _context, error) => output.push(`error ${(error as Error).message}`) : null, last);
  return out;
}

describe('_ssrAwait', () => {
  it('renders the content with the component as this when every resource holds a value', () => {
    expect(render([resourceOf('resolved', 1), resourceOf('local', 2)])).toEqual(['<!--xd-a:0-->', 'content of page', '<!--/xd-a-->']);
  });

  it('renders the @loading when a resource loads, or reloads with no value', () => {
    expect(render([resourceOf('resolved', 1), resourceOf('loading')])).toEqual(['<!--xd-a:1-->', 'loading', '<!--/xd-a-->']);
    expect(render([resourceOf('reloading')])).toEqual(['<!--xd-a:1-->', 'loading', '<!--/xd-a-->']);
  });

  it('keeps the content of a resource reloading with its value', () => {
    expect(render([resourceOf('reloading', 1)])).toEqual(['<!--xd-a:0-->', 'content of page', '<!--/xd-a-->']);
  });

  it('renders the @error with the error of the first resource in error, before a loading one', () => {
    expect(render([resourceOf('loading'), resourceOf('error', undefined, new Error('first')), resourceOf('error', undefined, new Error('second'))])).toEqual(['<!--xd-a:2-->', 'error first', '<!--/xd-a-->']);
  });

  it('renders nothing for an idle resource or one holding undefined', () => {
    expect(render([resourceOf('idle')])).toEqual(['<!--xd-a-->', '<!--/xd-a-->']);
    expect(render([resourceOf('resolved')])).toEqual(['<!--xd-a-->', '<!--/xd-a-->']);
  });

  it('writes the branch selected but missing, rendering nothing, and reports no error', () => {
    expect(render([resourceOf('loading')], {})).toEqual(['<!--xd-a:1-->', '<!--/xd-a-->']);
    expect(render([resourceOf('error', undefined, new Error('lost'))], {})).toEqual(['<!--xd-a:2-->', '<!--/xd-a-->']);
  });

  it('leaves out the closing marker of the last node of its parent', () => {
    expect(render([resourceOf('resolved', 1)], undefined, true)).toEqual(['<!--xd-a:0-->', 'content of page']);
  });
});
