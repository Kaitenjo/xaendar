/**
 * The package of the devtools.
 */
export const DEVTOOLS_PACKAGE = '@xaendar/devtools';

/**
 * The virtual module starting the devtools in a page of the dev server, before the application (see
 * `generateDevtoolsModule`).
 */
export const DEVTOOLS_MODULE = 'virtual:xaendar-devtools';

/**
 * The resolved id of {@link DEVTOOLS_MODULE}.
 */
export const RESOLVED_DEVTOOLS_MODULE = `\0${DEVTOOLS_MODULE}`;

/**
 * The path the dev server serves {@link DEVTOOLS_MODULE} at.
 */
export const DEVTOOLS_MODULE_PATH = `/@id/__x00__${DEVTOOLS_MODULE}`;

/**
 * The path the dev server serves the panel at, below its base.
 */
export const DEVTOOLS_PANEL_PATH = '/__xaendar/devtools/';
