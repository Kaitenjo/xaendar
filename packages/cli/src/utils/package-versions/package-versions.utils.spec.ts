import { describe, expect, it } from 'vitest';
import { unlockPackages, updateVersions } from './package-versions.utils';

describe('updateVersions()', () => {
  it('updates every package of Xaendar, keeping the operators and the format of the file', () => {
    const text = `{
	"name": "app",
	"version": "1.5.0",
	"dependencies": { "@xaendar/core": "^1.5.0", "other": "^1.5.0", "@acme/xaendar": "1.5.0" },
	"devDependencies": {"@xaendar/cli" : "~1.5"},
	"peerDependencies": { "@xaendar/signals": ">=1.5.0-beta.1", "@xaendar/types": "1.5.0" },
	"overrides": { "@xaendar/internals": "1.4.0" }
}
`;
    const updated = updateVersions(text, '1.6.0', []);

    expect(updated.text).toBe(`{
	"name": "app",
	"version": "1.5.0",
	"dependencies": { "@xaendar/core": "^1.6.0", "other": "^1.5.0", "@acme/xaendar": "1.5.0" },
	"devDependencies": {"@xaendar/cli" : "~1.6.0"},
	"peerDependencies": { "@xaendar/signals": ">=1.6.0", "@xaendar/types": "1.6.0" },
	"overrides": { "@xaendar/internals": "1.6.0" }
}
`);
    expect(updated.changes).toContainEqual({ name: '@xaendar/core', from: '^1.5.0', to: '^1.6.0' });
    expect(updated.changes).toHaveLength(5);
  });

  it.each(['workspace:*', 'catalog:', 'file:../core', 'latest', '*', '1.x', '^1.5.0 || ^2.0.0', 'npm:@acme/core@1.5.0'])('leaves %s as it is, telling it', from => {
    const text = JSON.stringify({ dependencies: { '@xaendar/core': from } });
    expect(updateVersions(text, '1.6.0', [])).toEqual({ text, changes: [{ name: '@xaendar/core', from }] });
  });

  it('changes nothing in a file with the version already', () => {
    const text = '{ "dependencies": { "@xaendar/core": "^1.6.0" } }';
    expect(updateVersions(text, '1.6.0', [])).toEqual({ text, changes: [] });
  });

  it('adds the packages core is installed with after it, with its range and the format of the file, wherever it is declared', () => {
    const text = '{\n  "dependencies": {\n    "@xaendar/core": "1.5.0",\n    "zod": "^4.0.0"\n  },\n  "peerDependencies": {"@xaendar/core":"^1.6.0"}\n}\n';

    expect(updateVersions(text, '1.6.0', ['@xaendar/reactivity'])).toEqual({
      text: '{\n  "dependencies": {\n    "@xaendar/core": "1.6.0",\n    "@xaendar/reactivity": "1.6.0",\n    "zod": "^4.0.0"\n  },\n  "peerDependencies": {"@xaendar/core":"^1.6.0","@xaendar/reactivity":"^1.6.0"}\n}\n',
      changes: [{ name: '@xaendar/core', from: '1.5.0', to: '1.6.0' }, { name: '@xaendar/reactivity', to: '1.6.0' }, { name: '@xaendar/reactivity', to: '^1.6.0' }]
    });
  });

  it.each([
    ['declared in any field', { dependencies: { '@xaendar/core': '1.6.0' }, devDependencies: { '@xaendar/reactivity': '1.6.0' } }],
    ['of a file without core', { dependencies: { '@xaendar/types': '1.6.0' } }]
  ])('adds none %s', (_title, content) => {
    const text = JSON.stringify(content);
    expect(updateVersions(text, '1.6.0', ['@xaendar/reactivity'])).toEqual({ text, changes: [] });
  });
});

describe('unlockPackages()', () => {
  it('removes the packages of Xaendar installed at any depth, keeping the others and the links', () => {
    const kept = {
      '': { dependencies: { '@xaendar/core': '^1.5.0' } },
      'node_modules/vite': { version: '8.0.0' },
      'node_modules/@xaendar/own': { link: true },
      'node_modules/@xaendar/cli/node_modules/vite': { version: '7.0.0' }
    };
    const text = JSON.stringify({
      lockfileVersion: 3,
      packages: { ...kept, 'node_modules/@xaendar/core': { version: '1.5.0' }, 'node_modules/ui/node_modules/@xaendar/core': { version: '1.4.0' } }
    });

    expect(JSON.parse(unlockPackages(text))).toEqual({ lockfileVersion: 3, packages: kept });
  });

  it.each(['{ "lockfileVersion": 1 }', '{ "packages": {} }', '<<<<<<< HEAD'])('leaves %s as it is', text => {
    expect(unlockPackages(text)).toBe(text);
  });
});
