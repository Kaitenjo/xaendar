import changelog from './changelog.json';

/**
 * The kinds of change, in the order a release lists them.
 */
export const CHANGE_TYPES = ['breaking', 'feature', 'fix'] as const;

/**
 * The kind of a change.
 */
export type ChangeType = typeof CHANGE_TYPES[number];

/**
 * A change of a release.
 */
export type ReleasedChange = {
  /**
   * The kind of change.
   */
  readonly type: ChangeType;
  /**
   * The folders under `packages/` the change is in, or `claude-plugin`.
   */
  readonly packages: readonly string[];
  /**
   * What changes, in English, in HTML.
   */
  readonly en: string;
  /**
   * What changes, in Italian, in HTML.
   */
  readonly it: string;
};

/**
 * A release of the packages.
 */
export type Release = {
  /**
   * The version.
   */
  readonly version: string;
  /**
   * The day of the release, `YYYY-MM-DD`, in UTC.
   */
  readonly date: string;
  /**
   * The changes, breaking changes first, then features, then fixes.
   */
  readonly changes: readonly ReleasedChange[];
};

/**
 * The releases, the latest first: `changelog.json`, which the release writes from the files of `changelog/unreleased`
 * (`schematics/src/release-changelog.ts`).
 */
export const RELEASES = changelog.releases as readonly Release[];
