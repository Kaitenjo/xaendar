import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { checkManifest } from './manifest-check.utils';

describe('checkManifest', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'xaendar-pwa-'));
    mkdirSync(join(dir, 'icons'));
    writeFileSync(join(dir, 'icons/192.png'), '');
    return () => rmSync(dir, { recursive: true });
  });

  it('says nothing about an application browsers offer to install', () => {
    const icons = [{ src: 'icons/192.png', sizes: '96x96 192x192' }, { src: '/other/512.png', sizes: '512X512' }, { src: 'https://cdn.test/1.png' }];
    expect(checkManifest({ name: 'App', start_url: '.', display: 'standalone', icons }, dir, 'manifest.webmanifest')).toEqual([]);
    expect(checkManifest({ short_name: 'App', start_url: '.', display_override: ['minimal-ui'], icons: [{ src: '192.png', sizes: 'any' }] }, dir, 'icons/app.webmanifest')).toEqual([]);
  });

  it('tells everything missing', () => {
    expect(checkManifest({}, dir, 'manifest.webmanifest')).toEqual([
      'it has no "name"',
      'it has no "start_url": write "." for the root of the application',
      'its "display" is not "standalone", "fullscreen" nor "minimal-ui"',
      'it has no icon of 192x192 pixels',
      'it has no icon of 512x512 pixels'
    ]);
    expect(checkManifest({ name: 'App', start_url: '.', display: 'browser', icons: [{ src: 'gone.png', sizes: '192x192' }] }, dir, 'manifest.webmanifest')).toEqual([
      'its "display" is not "standalone", "fullscreen" nor "minimal-ui"',
      'it has no icon of 512x512 pixels',
      'its icon "gone.png" does not exist: add it to the public folder'
    ]);
  });
});
