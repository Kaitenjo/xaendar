import { describe, expect, it } from 'vitest';
import { CLIENT_RENDERING, SERVER_RENDERING } from '../../rendering/rendering';
import { viteConfigTs } from './vite-config-ts';

describe('viteConfigTs(CLIENT_RENDERING)', () => {
  it('sets src as the project root and opens the dev server on port 4200', () => {
    const result = viteConfigTs(CLIENT_RENDERING);

    expect(result).toContain("root: 'src'");
    expect(result).toContain('open: true');
    expect(result).toContain('port: 4200');
    expect(result).toContain('outDir: \'../dist\'');
  });

  it('reads the .env files beside package.json, not in src', () => {
    expect(viteConfigTs(CLIENT_RENDERING)).toContain("envDir: '..'");
  });

  it('builds the application of the browser into dist/client for a project rendering on the server', () => {
    expect(viteConfigTs(SERVER_RENDERING)).toContain('outDir: \'../dist/client\'');
  });
});
