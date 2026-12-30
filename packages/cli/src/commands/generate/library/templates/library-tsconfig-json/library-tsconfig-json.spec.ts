import { describe, expect, it } from 'vitest';
import { libraryTsconfigJson } from './library-tsconfig-json';

describe('libraryTsconfigJson()', () => {
  it('extends the tsconfig.json of the workspace for the sources of the library, with the checks of its declarations', () => {
    expect(JSON.parse(libraryTsconfigJson())).toEqual({ extends: '../../tsconfig.json', compilerOptions: { declaration: true }, include: ['src/**/*.ts'], exclude: ['**/*.spec.ts'] });
  });
});
