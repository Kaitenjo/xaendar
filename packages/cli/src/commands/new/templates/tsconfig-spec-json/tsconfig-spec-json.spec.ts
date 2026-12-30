import { describe, expect, it } from 'vitest';
import { tsconfigSpecJson } from './tsconfig-spec-json';

describe('tsconfigSpecJson()', () => {
  it('holds the configuration of Vite and the specs, the ones of the libraries included, with the options of tsconfig.json', () => {
    expect(JSON.parse(tsconfigSpecJson())).toEqual({ extends: './tsconfig.json', include: ['vite.config.ts', 'src/**/*.spec.ts', 'libraries/*/src/**/*.spec.ts'] });
  });
});
