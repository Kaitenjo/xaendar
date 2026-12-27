import { join } from 'node:path';
import { minifySync } from 'vite';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { eventContract } = await import('../event-contract/event-contract.util');
const { createSwap } = await import('../swap-part/swap-part.util');
const { CREATE_SWAP_SCRIPT, EVENT_CONTRACT_SCRIPT } = await import('./inline-scripts.util');

/**
 * Writes a constant holding the minified text of a function.
 */
function writeConstant(name: string, fn: (...args: never[]) => unknown, description: string): string {
  const { code, errors } = minifySync('script.js', `script=${fn.toString()}`, { compress: { target: 'es2022' }, codegen: { removeWhitespace: true } });
  expect(errors).toEqual([]);
  const text = code.trim().replace(/^script=/, '').replace(/;$/, '').replaceAll('\\', '\\\\').replaceAll('\'', '\\\'');
  return `/**\n * ${description}\n */\nexport const ${name} = '${text}';\n`;
}

describe('the inline scripts of a page', () => {
  /*
    Run with `-u` to write the file again after a change of the functions:
      npx vitest run packages/ssr/src/utils/inline-scripts -u
  */
  it('are the minified text of their functions', async () => {
    const source = [
      '/*\n  Written by inline-scripts.util.spec.ts from the functions the comments name: never edit it by hand, run\n    npx vitest run packages/ssr/src/utils/inline-scripts -u\n  The text is a constant, not the one of the functions as the server runs: the bundler of an application adds to them the calls\n  to its helpers (`__name` of esbuild with `keepNames`, the default of wrangler), which no page has.\n*/\n',
      writeConstant('EVENT_CONTRACT_SCRIPT', eventContract, 'The text of `eventContract`, minified.'),
      writeConstant('CREATE_SWAP_SCRIPT', createSwap, 'The text of `createSwap`, minified.')
    ].join('\n');
    await expect(source).toMatchFileSnapshot(join(import.meta.dirname, 'inline-scripts.util.ts'));
  });

  it('never end the script holding them, nor open a comment in it', () => {
    expect(EVENT_CONTRACT_SCRIPT + CREATE_SWAP_SCRIPT).not.toMatch(/<(?:\/script|script|!--)/i);
  });
});
