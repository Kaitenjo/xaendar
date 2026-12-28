import { existsSync } from 'node:fs';
import { join } from 'node:path';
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
 * Finds what keeps browsers from offering to install an application.
 *
 * @param manifest - Its web app manifest.
 * @param dir - The folder of the build.
 * @param path - The path of the manifest in it, which the URLs of the icons are relative to.
 * @returns What is missing, one sentence each.
 */
export function checkManifest(manifest: AppManifest, dir: string, path: string): string[] {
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
  const sizes = icons.flatMap(icon => (icon.sizes ?? '').toLowerCase().split(/\s+/));
  for (const size of ICON_SIZES) {
    if (!sizes.includes('any') && !sizes.some(value => Number.parseInt(value) >= size)) {
      problems.push(`it has no icon of ${size}x${size} pixels`);
    }
  }

  for (const { src } of icons) {
    // The root of the site may not be the one of the build
    if (!/^(?:\/|[a-z][a-z\d+.-]*:)/i.test(src) && !existsSync(join(dir, path, '..', src))) {
      problems.push(`its icon "${src}" does not exist: add it to the public folder`);
    }
  }

  return problems;
}
