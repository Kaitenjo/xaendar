/**
 * The packages whose changes the users of the VS Code extension see, as the lines of `CHANGELOG.md` name them.
 */
const EXTENSION_PACKAGES = ['VS Code extension', '@xaendar/language-server', '@xaendar/language-core'];

/**
 * What the changelog of the extension says before its releases.
 */
const INTRODUCTION = `# Changelog

The changes of each release of the extension, the latest first; a release that did not change it is not listed. The ones of every \`@xaendar/*\` package are in the [changelog of Xaendar](https://xaendar.eu/en/reference/changelog).
`;

/**
 * Keeps, under each heading of a level, the parts that still say something.
 *
 * @param text - The text to divide at its headings.
 * @param heading - The marks of the headings, with the space after them (`## `).
 * @param filter - What is left of the content under a heading, empty when nothing is.
 * @returns The headings left, each with its content.
 */
function filterSections(text: string, heading: string, filter: (content: string) => string): string {
  let result = '';
  for (const section of text.split(new RegExp(`^${heading}`, 'm')).slice(1)) {
    const end = section.indexOf('\n');
    const content = filter(section.slice(end + 1));
    if (content) {
      result += `\n${heading}${section.slice(0, end)}\n${content}`;
    }
  }

  return result;
}

/**
 * Tells whether a line of `CHANGELOG.md` (`- **VS Code extension**, **@xaendar/language-core**: …`, as
 * `release-changelog` writes it) is a change of the extension.
 *
 * @param line - The line.
 * @returns `true` when one of the packages it names is in the extension.
 */
function isExtensionChange(line: string): boolean {
  const packages = /^- (\*\*[^*]+\*\*(?:, \*\*[^*]+\*\*)*): /.exec(line)?.[1].slice(2, -2).split('**, **') ?? [];
  return packages.some(name => EXTENSION_PACKAGES.includes(name));
}

/**
 * Writes the `CHANGELOG.md` the page of the extension shows, on the Marketplace and in the editor: of the one of the
 * repository, the changes of the extension and of its language server alone, among which the ones of the other packages
 * would hide them.
 *
 * @param changelog - The `CHANGELOG.md` of the repository.
 * @returns The one of the extension.
 */
export function createExtensionChangelog(changelog: string): string {
  return INTRODUCTION + filterSections(changelog.replace(/\r\n/g, '\n'), '## ', release => filterSections(release, '### ', changes => {
    const kept = changes.split('\n').filter(isExtensionChange);
    return kept.length ? `\n${kept.join('\n')}\n` : '';
  }));
}
