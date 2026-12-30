import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { unescape } from 'node:querystring';
import type { AppManifest } from '../../types/app-manifest.type';

/**
 * How an application installed is shown: `browser` opens a tab, and browsers do not offer to install it.
 */
const INSTALLED_DISPLAYS = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];

/**
 * The sizes of the icons browsers ask an application for, in pixels: the one of the home screen and the one of the splash screen.
 */
const ICON_SIZES = [192, 512];

/**
 * A site to read the URLs of the icons against.
 */
const SITE = 'https://site.invalid';

/**
 * Finds what keeps browsers from offering to install an application.
 *
 * @param manifest - Its web app manifest.
 * @param dir - The folder of the build.
 * @param path - The path of the manifest in it, which the URLs of the icons are relative to.
 * @param base - The `base` of the build.
 * @returns What is missing, one sentence each.
 */
export function checkManifest(manifest: AppManifest, dir: string, path: string, base: string): string[] {
  const problems = new Array<string>();
  if (!manifest.name && !manifest.short_name) {
    problems.push('it has no "name"');
  }

  if (!manifest.start_url) {
    problems.push('it has no "start_url": write "." for the root of the application');
  }

  if (![manifest.display ?? '', ...manifest.display_override ?? []].some(display => INSTALLED_DISPLAYS.includes(display))) {
    problems.push('its "display" is not "standalone", "fullscreen" nor "minimal-ui"');
  }

  const icons = manifest.icons ?? [];
  // The others are drawn cut (`maskable`) or in one color (`monochrome`)
  const plain = icons.filter(({ purpose }) => !purpose?.trim() || /(?:^|\s)any(?:\s|$)/i.test(purpose));
  for (const size of ICON_SIZES) {
    if (!hasSize(plain, size)) {
      const refused = hasSize(icons, size) ? ' to show as it is: add one without "purpose" beside the "maskable" or "monochrome" one' : '';
      problems.push(`it has no icon of ${size}x${size} pixels${refused}`);
    }
  }

  for (const { src } of icons) {
    if (!src) {
      problems.push('one of its icons has no "src"');
      continue;
    }

    const file = findIcon(src, path, base);
    if (file !== undefined && !existsSync(join(dir, file))) {
      problems.push(`its icon "${src}" does not exist: add it to the public folder`);
    }
  }

  return problems;
}

/**
 * Tells whether some icons are large enough.
 *
 * @param icons - The icons.
 * @param size - The size asked for, in pixels.
 * @returns Whether one has at least that size, or any (`sizes: 'any'`).
 */
function hasSize(icons: NonNullable<AppManifest['icons']>, size: number): boolean {
  const sizes = icons.flatMap(icon => (icon.sizes ?? '').toLowerCase().split(/\s+/));
  return sizes.some(value => value === 'any' || Number.parseInt(value) >= size);
}

/**
 * Finds the file of an icon.
 *
 * @param src - The URL of the icon.
 * @param manifest - The path of the manifest in the build.
 * @param base - The `base` of the build.
 * @returns Its path in the build, `undefined` when it is out of it, or may be: a relative `base` does not tell which folder of the site
 *   the one of the build is.
 */
function findIcon(src: string, manifest: string, base: string): string | undefined {
  const isAbsolute = base.startsWith('/');
  // Any folder does for a relative URL, which may lead above it
  const root = new URL(isAbsolute ? base : '/app/', SITE).href;
  const url = new URL(manifest, root);
  if ((src.startsWith('/') && !isAbsolute) || !URL.canParse(src, url)) {
    return undefined;
  }

  const { origin, pathname } = new URL(src, url);
  const address = `${origin}${pathname}`;
  return address.startsWith(root) ? unescape(address.slice(root.length)) : undefined;
}
