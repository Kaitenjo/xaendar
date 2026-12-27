/**
 * Gives the URL of the main entry of this package, which a worker imports: its code has no module to resolve a name from.
 *
 * @returns The URL.
 */
export function getCommonUrl(): string {
  return import.meta.resolve('@xaendar/common');
}
