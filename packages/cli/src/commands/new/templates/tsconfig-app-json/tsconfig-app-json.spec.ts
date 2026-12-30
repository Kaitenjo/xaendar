import { describe, expect, it } from 'vitest';
import { CLIENT_RENDERING, SERVER_RENDERING } from '../../rendering/rendering';
import { tsconfigAppJson } from './tsconfig-app-json';

describe('tsconfigAppJson()', () => {
  it('holds the files of src but the specs, with the options of tsconfig.json', () => {
    expect(JSON.parse(tsconfigAppJson(CLIENT_RENDERING))).toEqual({ extends: './tsconfig.json', include: ['src/**/*.ts'], exclude: ['dist', 'node_modules', '**/*.spec.ts'] });
  });

  it('includes the files of the rendering after the ones of src, in their order', () => {
    expect(JSON.parse(tsconfigAppJson(SERVER_RENDERING)).include).toEqual(['src/**/*.ts', 'server.ts']);
    expect(JSON.parse(tsconfigAppJson({ include: ['server.ts', 'scripts/*.ts'] })).include).toEqual(['src/**/*.ts', 'server.ts', 'scripts/*.ts']);
  });
});
