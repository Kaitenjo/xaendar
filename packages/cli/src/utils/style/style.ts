import type { Style } from '../../types/style.type';

/**
 * The stylesheet formats a project can use, which are also the extensions of its stylesheets.
 */
export const STYLES = ['css', 'scss', 'sass', 'less'] as const;

/**
 * The package compiling each preprocessed format, with the version installed in a new project.
 */
export const STYLE_PREPROCESSORS: Partial<Record<Style, { name: string, version: string }>> = {
  scss: { name: 'sass', version: '^1.108.2' },
  sass: { name: 'sass', version: '^1.108.2' },
  less: { name: 'less', version: '^4.9.1' }
};

/**
 * Checks whether a value is one of the supported stylesheet formats.
 *
 * @param value - The value to check.
 * @returns `true` if the value is a {@link Style}.
 */
export function isStyle(value: string): value is Style {
  return (STYLES as readonly string[]).includes(value);
}
