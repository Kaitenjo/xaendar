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
    const icons = [{ src: 'icons/192.png', sizes: '96x96 192x192' }, { src: 'icons/192.png?v=2', sizes: '512X512', purpose: 'maskable ANY' }, { src: 'https://cdn.test/1.png' }];
    expect(checkManifest({ name: 'App', start_url: '.', display: 'standalone', icons }, dir, 'manifest.webmanifest', '/')).toEqual([]);
    expect(checkManifest({ short_name: 'App', start_url: '.', display_override: ['minimal-ui'], icons: [{ src: '192.png', sizes: 'any' }] }, dir, 'icons/app.webmanifest', './')).toEqual([]);
  });

  it('tells everything missing', () => {
    expect(checkManifest({}, dir, 'manifest.webmanifest', '/')).toEqual([
      'it has no "name"',
      'it has no "start_url": write "." for the root of the application',
      'its "display" is not "standalone", "fullscreen" nor "minimal-ui"',
      'it has no icon of 192x192 pixels',
      'it has no icon of 512x512 pixels'
    ]);
    expect(checkManifest({ name: 'App', start_url: '.', display: 'browser', icons: [{ src: 'gone.png', sizes: '192x192' }] }, dir, 'manifest.webmanifest', '/')).toEqual([
      'its "display" is not "standalone", "fullscreen" nor "minimal-ui"',
      'it has no icon of 512x512 pixels',
      'its icon "gone.png" does not exist: add it to the public folder'
    ]);
    expect(checkManifest({ name: 'App', start_url: '.', display: 'standalone', icons: [{ sizes: 'any' }] }, dir, 'manifest.webmanifest', '/')).toEqual(['one of its icons has no "src"']);
  });

  it('counts only the icons browsers show as they are', () => {
    const check = (purpose: string) => checkManifest({ name: 'App', start_url: '.', display: 'standalone', icons: [{ src: 'icons/192.png', sizes: '192x192 512x512', purpose }] }, dir, 'manifest.webmanifest', '/');
    const missing = [192, 512].map(size => `it has no icon of ${size}x${size} pixels to show as it is: add one without "purpose" beside the "maskable" or "monochrome" one`);
    expect(check('maskable')).toEqual(missing);
    expect(check('monochrome maskable')).toEqual(missing);
    expect(check('')).toEqual([]);
    expect(check('any')).toEqual([]);
  });

  it.each([
    ['/', '/icons/192.png', true],
    ['/', '/icons/512.png', false],
    ['/', 'icons/%3192.png', true],
    ['/', 'icons/100%.png', false],
    ['/app/', '/app/icons/192.png', true],
    ['/app/', '/app/icons/512.png', false],
    // Out of the build, or maybe so
    ['/app/', '/icons/512.png', true],
    ['./', '/icons/512.png', true],
    ['./', '../512.png', true],
    ['./', 'icons/512.png', false],
    ['/', 'https://cdn.test/512.png', true],
    ['/', '//cdn.test/512.png', true],
    ['/', 'https://[', true]
  ])('with the base "%s" looks for the icon "%s"', (base, src, found) => {
    const problems = checkManifest({ name: 'App', start_url: '.', display: 'standalone', icons: [{ src, sizes: 'any' }] }, dir, 'manifest.webmanifest', base);
    expect(problems).toEqual(found ? [] : [`its icon "${src}" does not exist: add it to the public folder`]);
  });
});
