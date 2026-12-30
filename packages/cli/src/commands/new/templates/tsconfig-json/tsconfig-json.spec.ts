import { describe, expect, it } from 'vitest';
import { CLIENT_RENDERING, SERVER_RENDERING } from '../../rendering/rendering';
import { tsconfigJson } from './tsconfig-json';

describe('tsconfigJson()', () => {
  it('produces valid JSON', () => {
    expect(() => JSON.parse(tsconfigJson(CLIENT_RENDERING))).not.toThrow();
    expect(() => JSON.parse(tsconfigJson(SERVER_RENDERING))).not.toThrow();
  });

  it('targets bundler module resolution, with the types of Vite alone for a project rendering in the browser only', () => {
    const { compilerOptions } = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(compilerOptions.moduleResolution).toBe('bundler');
    expect(compilerOptions.types).toEqual(['vite/client']);
  });

  it('holds no file, only the projects of the application and of the specs', () => {
    const result = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(result.files).toEqual([]);
    expect(result).not.toHaveProperty('include');
    expect(result.references).toEqual([{ path: './tsconfig.app.json' }, { path: './tsconfig.spec.json' }]);
  });

  it('sets no rootDir, which would reject the files included outside of src', () => {
    expect(JSON.parse(tsconfigJson(SERVER_RENDERING)).compilerOptions.rootDir).toBeUndefined();
  });

  it.each(['declaration', 'declarationMap', 'sourceMap', 'outDir'])('emits nothing and does not set %s: the checks of the declarations would refuse types an application can infer', option => {
    const { compilerOptions } = JSON.parse(tsconfigJson(CLIENT_RENDERING));

    expect(compilerOptions.noEmit).toBe(true);
    expect(compilerOptions).not.toHaveProperty(option);
  });

  it('adds the types of Node for a project rendering on the server', () => {
    expect(JSON.parse(tsconfigJson(SERVER_RENDERING)).compilerOptions.types).toEqual(['vite/client', 'node']);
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
});
