import { describe, expect, it } from 'vitest';
import { CLIENT_RENDERING, SERVER_RENDERING } from '../../rendering/rendering';
import { tsconfigJson } from './tsconfig-json';

describe('tsconfigJson()', () => {
  it('produces valid JSON', () => {
    expect(() => JSON.parse(tsconfigJson(CLIENT_RENDERING))).not.toThrow();
    expect(() => JSON.parse(tsconfigJson(SERVER_RENDERING))).not.toThrow();
  });

  it('targets bundler module resolution and excludes spec files', () => {
    const result = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(result.compilerOptions.moduleResolution).toBe('bundler');
    expect(result.exclude).toContain('**/*.spec.ts');
  });

  it('includes only the files of src, with the types of Vite alone, for a project rendering in the browser only', () => {
    const result = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(result.include).toEqual(['src/**/*.ts']);
    expect(result.compilerOptions.types).toEqual(['vite/client']);
  });

  it('sets no rootDir, which would reject the files included outside of src', () => {
    expect(JSON.parse(tsconfigJson(SERVER_RENDERING)).compilerOptions.rootDir).toBeUndefined();
  });

  it.each(['declaration', 'declarationMap', 'sourceMap', 'outDir'])('emits nothing and does not set %s: the checks of the declarations would refuse types an application can infer', option => {
    const { compilerOptions } = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(compilerOptions.noEmit).toBe(true);
    expect(compilerOptions).not.toHaveProperty(option);
  });

  it('adds the types of Node and the server for a project rendering on the server', () => {
    const result = JSON.parse(tsconfigJson(SERVER_RENDERING));

    expect(result.compilerOptions.types).toEqual(['vite/client', 'node']);
    expect(result.include).toEqual(['src/**/*.ts', 'server.ts']);
  });

  it('writes the types of the rendering after the ones of Vite, in their order', () => {
    const content = tsconfigJson({ types: ['node', 'web'] });

    expect(content).toContain([
      '    "paths": {',
      '      "@/*": ["./src/*"]',
      '    },',
      '    "types": ["vite/client", "node", "web"]',
      '  },'
    ].join('\n'));
  });

  it('includes each file of the rendering after the ones of src, in its order', () => {
    expect(tsconfigJson({ include: ['server.ts', 'scripts/*.ts'] })).toContain('"include": ["src/**/*.ts", "server.ts", "scripts/*.ts"],');
  });
});
