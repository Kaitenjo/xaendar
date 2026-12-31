/**
 * A dependency on a package of Xaendar, as a `package.json` declares it.
 */
export type VersionChange = {
  /**
   * The name of the package (`@xaendar/core`).
   */
  readonly name: string;
  /**
   * The version declared (`^1.5.0`), `undefined` for a package added.
   */
  readonly from?: string;
  /**
   * The version it is updated to, the operator before it kept (`^1.6.0`), `undefined` for one left as it is: a tag, a
   * path, a protocol of the package manager (`workspace:*`, `catalog:`) or a range of more versions.
   */
  readonly to?: string;
};
