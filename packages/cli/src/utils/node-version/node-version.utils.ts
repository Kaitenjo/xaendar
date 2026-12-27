/**
 * Tells whether a version of Node is in a range of versions.
 *
 * @param range - The range, as the `engines.node` of the root `package.json` writes it: versions of three numbers after
 *   `^` or `>=`, separated by `||`.
 * @param version - The version of Node, as `process.versions.node` gives it.
 * @returns `true` when one of the parts of the range accepts the version.
 */
export function supportsNode(range: string, version: string): boolean {
  const [major, minor, patch] = version.split('.').map(part => parseInt(part, 10));
  return Array.from(range.matchAll(/(\^|>=)(\d+)\.(\d+)\.(\d+)/g)).some(([, operator, ...lowest]) => {
    const [lowestMajor, lowestMinor, lowestPatch] = lowest.map(Number);
    if (major !== lowestMajor) {
      return operator === '>=' && major > lowestMajor;
    }

    return minor === lowestMinor ? patch >= lowestPatch : minor > lowestMinor;
  });
}
