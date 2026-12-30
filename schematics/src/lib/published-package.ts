import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { XaendarPackageJson } from '../types/xaendar-package-json.type.js';

/**
 * The folder of the packages. The scripts run from the `schematics` directory.
 */
const PACKAGES_PATH = '../packages';

/**
 * The address of the documentation, which the `homepage` of every package is a page of.
 */
const DOCS_ORIGIN = 'https://xaendar.eu/en/';

/**
 * The longest description of a package: the pages listing the packages cut a longer one.
 */
const MAX_DESCRIPTION_LENGTH = 160;

/**
 * Checks that a package declares what its page on npm, or on the Marketplace, shows: a description short enough to be
 * read whole, the keywords it is found by, the page of the documentation about it, its author, its license and its
 * folder in the repository; and that it asks its projects for no package they never heard of (see {@link findHiddenPeers}).
 *
 * @param projectName - The folder name of the project (e.g. `"compiler"`).
 * @param pkg - The `package.json` of the project.
 * @throws If a field is missing or not as expected, naming all of them, or the `package.json` of a peer cannot be read.
 */
export function assertPackageMetadata(projectName: string, pkg: XaendarPackageJson): void {
  const { author, description, homepage, keywords, license, repository } = pkg;
  const problems: string[] = [];
  if (!description || description.length > MAX_DESCRIPTION_LENGTH) {
    problems.push(`description must have from 1 to ${MAX_DESCRIPTION_LENGTH} characters (it has ${description?.length ?? 0})`);
  }

  if (!keywords?.length) {
    problems.push('keywords is empty');
  }

  if (!homepage?.toString().startsWith(DOCS_ORIGIN)) {
    problems.push(`homepage is not a page of ${DOCS_ORIGIN}`);
  }

  if (!author || !license) {
    problems.push('author or license is missing');
  }

  if (typeof repository !== 'object' || repository.directory !== `packages/${projectName}`) {
    problems.push(`repository.directory is not packages/${projectName}`);
  }

  const hiddenPeers = findHiddenPeers(pkg);
  if (hiddenPeers.length > 0) {
    problems.push(`${hiddenPeers.join(', ')} must be among the dependencies, not the peers: no project names a package only the others install`);
  }

  if (problems.length > 0) {
    throw new Error(`packages/${projectName}/package.json: ${problems.join('; ')}`);
  }
}

/**
 * Finds the peers of a package that only the other packages install (`xaendar.install` is `false`), so that no project
 * names them: yarn leaves out such a peer, as npm does with `--legacy-peer-deps`, and npm refuses its next version while a
 * lockfile holds the previous one. An exact entry of the `dependencies` gives a project one copy all the same.
 *
 * @param pkg - The `package.json` of the project.
 * @returns The names of the peers.
 * @throws If the `package.json` of a peer cannot be read.
 */
function findHiddenPeers(pkg: XaendarPackageJson): string[] {
  return Object.keys(pkg.peerDependencies ?? {})
    .filter(name => name.startsWith('@xaendar/'))
    .filter(name => {
      const peer: XaendarPackageJson = JSON.parse(readFileSync(resolve(PACKAGES_PATH, name.slice('@xaendar/'.length), 'package.json'), 'utf-8'));
      return peer.xaendar?.install === false;
    });
}

/**
 * Gives the built package what every published package carries, whichever tool built it (Vite, tsup, `xd build`): the
 * fields of its page on npm, the versions of Node it runs on (see {@link readNodeRange}), the `LICENSE` file of the
 * repository and a `README.md`, its own if it has one, else one made from its `package.json`.
 *
 * @param projectName - The folder name of the project (e.g. `"compiler"`).
 * @param pkg - The `package.json` of the project.
 * @throws If the root `package.json` declares no version of Node, or a file cannot be read or written.
 */
export function completePublishedPackage(projectName: string, pkg: XaendarPackageJson): void {
  const { author, description, homepage, keywords, license, name, repository, version } = pkg;
  const outDir = resolve('../dist/@xaendar', projectName);
  const packageJsonPath = resolve(outDir, 'package.json');
  const distPkg: XaendarPackageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
  const node = readNodeRange(pkg);
  const metadata = { name, version, description, keywords, homepage, repository, license, author };
  // The metadata twice: the first time for its place, before the fields of the build, the second for its values
  const published = { ...metadata, ...distPkg, ...metadata, engines: node ? { node } : undefined };
  writeFileSync(packageJsonPath, JSON.stringify(published, null, 2), 'utf-8');
  copyFileSync('../LICENSE', resolve(outDir, 'LICENSE'));
  const readmePath = resolve(PACKAGES_PATH, projectName, 'README.md');
  if (existsSync(readmePath)) {
    copyFileSync(readmePath, resolve(outDir, 'README.md'));
  } else {
    writeFileSync(resolve(outDir, 'README.md'), createReadme(projectName, pkg), 'utf-8');
  }
}

/**
 * Reads the versions of Node a package runs on: the ones it declares, else the one of the root `package.json` for a
 * package for Node. A package for the browser that declares none has none: the bundler of any project takes it, whichever
 * Node it runs on, and an `engines` would have npm warn about it.
 *
 * @param pkg - The `package.json` of the project.
 * @returns The range of versions, `undefined` for a package of the browser alone.
 * @throws If the root `package.json` declares no version of Node.
 */
function readNodeRange(pkg: XaendarPackageJson): string | undefined {
  const declared = pkg.engines?.node;
  if (declared || pkg.xaendar?.target !== 'node') {
    return declared;
  }

  const root: XaendarPackageJson = JSON.parse(readFileSync('../package.json', 'utf-8'));
  const node = root.engines?.node;
  if (!node) {
    throw new Error('The root package.json declares no engines.node');
  }

  return node;
}

/**
 * Creates the `README.md` npm shows as the page of a package: what it does, how to install it, how to start with it for
 * a package that says it (`xaendar.usage`), where it is documented.
 *
 * @param projectName - The folder name of the project (e.g. `"compiler"`).
 * @param pkg - The `package.json` of the project.
 * @returns The content of the file.
 */
export function createReadme(projectName: string, pkg: XaendarPackageJson): string {
  const { install: declared, usage } = pkg.xaendar ?? {};
  const install = declared ?? `npm install ${pkg.name}`;
  // The ones a project adds to the ones it has: npm refuses the last version next to older ones, whose exact peers it is not
  const version = install && install.startsWith('npm install @xaendar/') ? `The packages of Xaendar work together only at the same version. In a project that has some already, name their version, \`${install.replace(/@xaendar\/[\w-]+/g, '$&@<version>')}\` (\`npx --no xd add\` does it in a project of the \`xd\` CLI), or update them all first with \`npx @xaendar/cli@latest update\`.

` : '';
  const example = usage ? `\`\`\`ts
${usage.join('\n')}
\`\`\`

` : '';
  return `# ${pkg.name}

${pkg.description}.

${install ? `\`\`\`bash\n${install}\n\`\`\`` : 'The packages of Xaendar that need it install it: there is no need to add it to a project.'}

${example}${version}- [Documentation](${pkg.homepage})
- [Source](https://github.com/Kaitenjo/xaendar/tree/main/packages/${projectName})
- [Changelog](${DOCS_ORIGIN}reference/changelog)
- [Issues](https://github.com/Kaitenjo/xaendar/issues)

Part of [Xaendar](${DOCS_ORIGIN}overview), declarative Web Components with fine-grained reactivity.
`;
}
