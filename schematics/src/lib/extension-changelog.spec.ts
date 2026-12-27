import { describe, expect, it } from 'vitest';
import { createExtensionChangelog } from './extension-changelog.ts';

const CHANGELOG = `# Changelog

The changes of each release.

<!-- releases -->

## 1.7.0 — 2027-02-01

### Breaking changes

- **@xaendar/core**: The option is gone, see **VS Code extension**: it tells.

### Features

- **@xaendar/compiler**, **@xaendar/language-core**: The editor completes \`@for\`.
- **@xaendar/router**: A route has a title.

### Fixes

- **VS Code extension**: The colors of \`## \` stay.
- **@xaendar/language-server**: The server starts.

## 1.6.1 — 2027-01-15

### Fixes

- **@xaendar/core**: A fix.

## 1.6.0 — 2027-01-02

### Fixes

- **@xaendar/language-core**, **Claude Code plugin**: A name is found.
`;

const RELEASES = `
## 1.7.0 — 2027-02-01

### Features

- **@xaendar/compiler**, **@xaendar/language-core**: The editor completes \`@for\`.

### Fixes

- **VS Code extension**: The colors of \`## \` stay.
- **@xaendar/language-server**: The server starts.

## 1.6.0 — 2027-01-02

### Fixes

- **@xaendar/language-core**, **Claude Code plugin**: A name is found.
`;

describe('createExtensionChangelog', () => {
  it('keeps the changes of the extension and of its language server, without the headings left empty', () => {
    const changelog = createExtensionChangelog(CHANGELOG);

    expect(changelog.slice(changelog.indexOf('\n## '))).toBe(RELEASES);
    expect(changelog).toMatch(/^# Changelog\n\nThe changes of each release of the extension/);
  });

  it('reads the changelog of a checkout on Windows', () => {
    expect(createExtensionChangelog(CHANGELOG.replace(/\n/g, '\r\n'))).toBe(createExtensionChangelog(CHANGELOG));
  });

  it('lists no release before the first one', () => {
    expect(createExtensionChangelog('# Changelog\n\n<!-- releases -->\n')).not.toContain('## ');
  });
});
