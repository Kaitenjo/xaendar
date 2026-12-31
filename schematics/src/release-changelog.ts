import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { PackageJson } from 'type-fest';

/**
 * Folder of the changes still to be released, one fragment each (see `changelog/README.md`). This script runs from the
 * `schematics` directory.
 */
const UNRELEASED_DIR = '../changelog/unreleased';

/**
 * The changelog of the repository, holding a section per release, the latest first.
 */
const CHANGELOG_MD = '../CHANGELOG.md';

/**
 * The line of `CHANGELOG.md` the section of a release is written after.
 */
const RELEASES_MARKER = '<!-- releases -->';

/**
 * The releases the Changelog page of the documentation shows, the latest first.
 */
const CHANGELOG_JSON = '../src/docs/src/pages/reference/changelog/changelog.json';

/**
 * Path of the root `package.json`, whose version names the release.
 */
const ROOT_PACKAGE_JSON = '../package.json';

/**
 * Folder of the packages, whose names a fragment lists.
 */
const PACKAGES_DIR = '../packages';

/**
 * What a fragment may list besides the packages: the Claude Code plugin, released with them.
 */
const OTHER_TARGETS = ['claude-plugin'];

/**
 * The kinds of change, in the order a release lists them, with the title of their part in `CHANGELOG.md`.
 */
const TYPES = {
  breaking: 'Breaking changes',
  feature: 'Features',
  fix: 'Fixes'
} as const;

/**
 * The kind of a change.
 */
type ChangeType = keyof typeof TYPES;

/**
 * A change still to be released: a file of {@link UNRELEASED_DIR}.
 */
type Fragment = {
  /**
   * The kind of change.
   */
  type: ChangeType;
  /**
   * The folders under `packages/` the change is in, or `claude-plugin`.
   */
  packages: string[];
  /**
   * What changes for the users, in English: one paragraph, code between backticks.
   */
  en: string;
  /**
   * The same in Italian.
   */
  it: string;
};

/**
 * A change of a release, as the page of the documentation reads it: the texts in HTML.
 */
type ReleasedChange = Fragment;

/**
 * A release, as the page of the documentation reads it.
 */
type Release = {
  /**
   * The version.
   */
  version: string;
  /**
   * The day of the release, `YYYY-MM-DD`, in UTC.
   */
  date: string;
  /**
   * The changes, breaking changes first, then features, then fixes.
   */
  changes: ReleasedChange[];
};

/**
 * Stops the release.
 *
 * @param message - Why the release stops.
 */
function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

/**
 * Lists the names of the fragments, in alphabetical order.
 *
 * @returns The names of the `.json` files of {@link UNRELEASED_DIR}.
 */
function listFragments(): string[] {
  return readdirSync(UNRELEASED_DIR).filter(name => name.endsWith('.json')).sort();
}

/**
 * Tells whether a text of a fragment can be written as it is into a line of `CHANGELOG.md` and turned into HTML:
 * not empty, on one line, its code between single backticks, the only ones {@link toHtml} reads: a doubled or an escaped
 * one, which Markdown reads as part of the code, would break the code of the page of the site.
 *
 * @param text - The text.
 * @returns `true` when it can.
 */
function isValidText(text: unknown): text is string {
  return typeof text === 'string' && text.trim() !== '' && !/[\r\n]|``|\\`/.test(text) && (text.match(/`/g)?.length ?? 0) % 2 === 0;
}

/**
 * Reads a fragment and checks its fields, stopping the release at the first one that is not as `changelog/README.md`
 * describes it: a change released with a wrong kind or package would be listed so in the changelog for good.
 *
 * @param name - The name of its file.
 * @param targets - What a fragment may list in `packages`.
 * @returns The fragment.
 */
function readFragment(name: string, targets: readonly string[]): Fragment {
  let fragment: Partial<Record<keyof Fragment, unknown>>;
  try {
    fragment = JSON.parse(readFileSync(`${UNRELEASED_DIR}/${name}`, { encoding: 'utf-8' }));
  } catch (error) {
    fail(`changelog/unreleased/${name} is not valid JSON: ${(error as Error).message}`);
  }

  const problems = new Array<string>();
  if (typeof fragment !== 'object' || fragment === null || Array.isArray(fragment)) {
    fail(`changelog/unreleased/${name} is not an object`);
  }

  const unknown = Object.keys(fragment).filter(key => !['type', 'packages', 'en', 'it'].includes(key));
  if (unknown.length) {
    problems.push(`unknown fields ${unknown.join(', ')}`);
  }

  if (typeof fragment.type !== 'string' || !Object.hasOwn(TYPES, fragment.type)) {
    problems.push(`"type" is one of ${Object.keys(TYPES).join(', ')}`);
  }

  const { packages } = fragment;
  if (!Array.isArray(packages) || !packages.length || packages.some(target => typeof target !== 'string' || !targets.includes(target)) || new Set(packages).size !== packages.length) {
    problems.push(`"packages" lists, once each, folders of packages/ or ${OTHER_TARGETS.join(', ')}`);
  }

  for (const lang of ['en', 'it'] as const) {
    if (!isValidText(fragment[lang])) {
      problems.push(`"${lang}" is a text on one line, its code between single backticks`);
    }
  }

  if (problems.length) {
    fail(`changelog/unreleased/${name}: ${problems.join('; ')}`);
  }

  return fragment as Fragment;
}

/**
 * Reads every fragment, in the order the release lists them: by kind, then by the first package they list, then by the
 * name of their file.
 *
 * @returns The fragments, each with the name of its file.
 */
function readFragments(): Array<{ name: string, fragment: Fragment }> {
  const targets = readdirSync(PACKAGES_DIR).concat(OTHER_TARGETS);
  const types = Object.keys(TYPES);
  return listFragments()
    .map(name => ({ name, fragment: readFragment(name, targets) }))
    .sort((a, b) => types.indexOf(a.fragment.type) - types.indexOf(b.fragment.type)
      || a.fragment.packages[0].localeCompare(b.fragment.packages[0])
      || a.name.localeCompare(b.name));
}

/**
 * Checks that the changes are ones the version to release may hold: a patch holds fixes alone, since a project asking
 * for `~1.5.2` updates to it expecting nothing else, and a version published cannot be taken back.
 *
 * @param fragments - The changes.
 * @param bump - The part of the version the release increases, or `none`; `undefined` outside a release.
 */
function checkBump(fragments: ReadonlyArray<{ fragment: Fragment }>, bump: string | undefined): void {
  const others = fragments.filter(({ fragment }) => fragment.type !== 'fix');
  if (bump === 'patch' && others.length) {
    const breaking = others.filter(({ fragment }) => fragment.type === 'breaking').length;
    fail(`A patch holds fixes alone, but changelog/unreleased holds ${breaking} breaking change(s) and ${others.length - breaking} feature(s): release a minor or a major`);
  }
}

/**
 * Names a package as its users know it.
 *
 * @param target - A folder of `packages/`, or `claude-plugin`.
 * @returns Its name.
 */
function labelOf(target: string): string {
  if (target === 'claude-plugin') {
    return 'Claude Code plugin';
  }

  if (target === 'vscode-client') {
    return 'VS Code extension';
  }

  // The package npm create runs is published without the scope of the others
  return target === 'create-xaendar' ? target : `@xaendar/${target}`;
}

/**
 * Turns a text of a fragment into HTML: escaped, its code between backticks in `<code>`.
 *
 * @param text - The text.
 * @returns The HTML.
 */
function toHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return escaped.replace(/`([^`]*)`/g, '<code>$1</code>');
}

/**
 * Writes the section of a release for `CHANGELOG.md`: a part per kind of change, a line per change.
 *
 * @param release - The release.
 * @param fragments - Its changes, in the order of `release.changes`, their texts as written, in Markdown.
 * @returns The section.
 */
function writeSection(release: Release, fragments: readonly Fragment[]): string {
  let section = `## ${release.version} — ${release.date}\n`;
  for (const type of Object.keys(TYPES) as ChangeType[]) {
    const changes = fragments.filter(fragment => fragment.type === type);
    if (changes.length) {
      section += `\n### ${TYPES[type]}\n\n${changes.map(change => `- ${change.packages.map(target => `**${labelOf(target)}**`).join(', ')}: ${change.en}`).join('\n')}\n`;
    }
  }

  return section;
}

/**
 * Reads the version of the root `package.json`, the one of the release.
 *
 * @returns The version.
 */
function readVersion(): string {
  const { version } = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, { encoding: 'utf-8' })) as PackageJson;
  if (!version) {
    fail(`${ROOT_PACKAGE_JSON} has no version`);
  }

  return version;
}

/**
 * Writes the changes still to be released into the changelog of the version of the root `package.json`, which
 * `update-version` wrote: a section of `CHANGELOG.md` and a release of the Changelog page of the documentation, which
 * shows it once the site is deployed after the release. Then removes their fragments, so the next release starts from
 * none: the commit of the release (`git commit --all`) holds the files written and the fragments removed, all tracked.
 *
 * Without fragments it writes nothing: a release run again with `--bump=none`, after the one that stopped wrote the
 * changelog, finds none. A version already in the changelog stops the release, since its changes would be listed in two
 * sections. With `--check` it only checks the fragments, before the release changes anything, and with
 * `--bump=<value>` that the version may hold them too (see {@link checkBump}).
 */
function releaseChangelog(): void {
  const fragments = readFragments();
  if (process.argv.includes('--check')) {
    checkBump(fragments, process.argv.find(argument => argument.startsWith('--bump='))?.slice('--bump='.length));
    console.log(`✅ ${fragments.length} change(s) to release, each fragment well formed`);
    return;
  }

  if (!fragments.length) {
    console.log('✅ No change to write into the changelog');
    return;
  }

  const version = readVersion();
  const changelog = readFileSync(CHANGELOG_MD, { encoding: 'utf-8' });
  const data = JSON.parse(readFileSync(CHANGELOG_JSON, { encoding: 'utf-8' })) as { releases: Release[] };
  if (data.releases.some(release => release.version === version) || changelog.includes(`\n## ${version} — `)) {
    fail(`The changelog already lists ${version}: release a new version for the changes of changelog/unreleased`);
  }

  if (!changelog.includes(RELEASES_MARKER)) {
    fail(`${CHANGELOG_MD} has lost the line ${RELEASES_MARKER}, which the sections are written after`);
  }

  const release: Release = {
    version,
    date: new Date().toISOString().slice(0, 10),
    changes: fragments.map(({ fragment }) => ({ type: fragment.type, packages: fragment.packages, en: toHtml(fragment.en), it: toHtml(fragment.it) }))
  };
  const section = writeSection(release, fragments.map(({ fragment }) => fragment));
  // Through a function: `$&`, `$'` and `$$` mean something in a replacement given as a text, and a change may name them
  writeFileSync(CHANGELOG_MD, changelog.replace(RELEASES_MARKER, () => `${RELEASES_MARKER}\n\n${section}`));
  writeFileSync(CHANGELOG_JSON, `${JSON.stringify({ releases: [release, ...data.releases] }, null, 2)}\n`);
  for (const { name } of fragments) {
    rmSync(`${UNRELEASED_DIR}/${name}`);
  }

  console.log(`✅ ${fragments.length} change(s) written into the changelog of ${version}`);
}

releaseChangelog();
