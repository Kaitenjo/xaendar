import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { supportsNode } from './node-version.utils';

describe('supportsNode', () => {
  it.each(['22.18.0', '22.24.0', '24.11.0', '24.11.1', '26.0.0', '26.0.0-nightly', '27.1.0'])('accepts Node %s, in the range the packages ask for', version => {
    const { engines } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../../package.json'), 'utf-8'));

    expect(supportsNode(engines.node, version)).toBe(true);
  });

  it.each(['18.20.8', '20.19.0', '22.17.1', '23.11.0', '24.10.0', '25.2.0'])('refuses Node %s', version => {
    const { engines } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../../package.json'), 'utf-8'));

    expect(supportsNode(engines.node, version)).toBe(false);
  });

  it('compares the last number too', () => {
    expect(supportsNode('^22.18.2', '22.18.1')).toBe(false);
    expect(supportsNode('^22.18.2', '22.18.2')).toBe(true);
  });
});
