import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import Module from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, parse } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LibraryManifest } from '../../types/library-manifest/library-manifest.type';
import { findCompilerExtensionEntries, findCompilerExtensionEntry, findLibrary, findPackageExtensionEntries, findPackageLibraries, readLibrary, readLibraryClass, readLibraryMetadata, readPackageJson } from './package-libraries.utils';

/**
 * Temporary directory holding the fixture projects.
 */
let root: string;

/**
 * The folder of the project depending on the libraries.
 */
let app: string;

/**
 * The root of the package of the library `@acme/ui`.
 */
let ui: string;

/**
 * Writes some files under the temporary directory, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary directory.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

/**
 * The manifest of a library exporting a card from its entry and from the path of its module.
 *
 * @param name - The name of the package.
 * @param fields - The fields replacing the ones of the manifest.
 * @returns The manifest.
 */
function manifestOf(name: string, fields?: Partial<LibraryManifest>): LibraryManifest {
  return Object.assign({
    schemaVersion: 2,
    name,
    version: '1.0.0',
    xaendar: '1.2.0',
    ssr: false,
    exports: { '.': { Card: 'card/card.xd.component#Card' }, './card/card.xd.component': { Card: 'card/card.xd.component#Card' } },
    declarations: {
      'card/card.xd.component#Card': { type: 'component', className: 'Card', selector: 'ui-card', module: './card/card.xd.component', types: './card/card.xd.component.d.ts', inputs: [], events: [] }
    },
    selectors: ['ui-card', 'ui-internal']
  }, fields);
}

/**
 * The `package.json` of a library whose manifest is `xaendar-manifest.json`.
 *
 * @param name - The name of the package.
 * @param fields - The other fields.
 * @returns The `package.json`.
 */
function packageJsonOf(name: string, fields?: object): object {
  return Object.assign({
    name,
    version: '1.0.0',
    exports: {
      '.': { types: './public-api.d.ts', default: './public-api.js' },
      './card/card.xd.component': { types: './card/card.xd.component.d.ts', default: './card/card.xd.component.js' },
      './package.json': './package.json'
    },
    xaendar: { manifest: './xaendar-manifest.json' }
  }, fields);
}

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-package-libraries-'))).replaceAll('\\', '/');
  app = `${root}/app`;
  ui = `${app}/node_modules/@acme/ui`;
  write({
    'app/package.json': { name: 'app', dependencies: { '@acme/ui': '^1.0.0', plain: '^1.0.0', missing: '^1.0.0' }, devDependencies: { '@acme/kit': '^1.0.0' } },
    'app/node_modules/@xaendar/core/package.json': { name: '@xaendar/core', version: '1.4.0' },
    'app/node_modules/plain/package.json': { name: 'plain', version: '1.0.0' },
    'app/node_modules/plain/index.d.ts': 'export declare const plain: number;\n',
    'app/node_modules/@acme/ui/package.json': packageJsonOf('@acme/ui'),
    'app/node_modules/@acme/ui/xaendar-manifest.json': manifestOf('@acme/ui'),
    'app/node_modules/@acme/ui/public-api.d.ts': 'export * from \'./card/card.xd.component.js\';\n',
    'app/node_modules/@acme/ui/card/card.xd.component.d.ts': 'export declare class Card {}\n',
    'app/node_modules/@acme/kit/package.json': packageJsonOf('@acme/kit', { dependencies: { '@acme/ui': '^1.0.0' }, peerDependencies: { '@acme/charts': '^1.0.0' } }),
    'app/node_modules/@acme/kit/xaendar-manifest.json': manifestOf('@acme/kit', { selectors: ['kit-card'] }),
    'app/node_modules/@acme/charts/package.json': packageJsonOf('@acme/charts'),
    'app/node_modules/@acme/charts/xaendar-manifest.json': manifestOf('@acme/charts', { selectors: ['charts-card'] }),
    'app/node_modules/@bad/json/package.json': packageJsonOf('@bad/json'),
    'app/node_modules/@bad/json/xaendar-manifest.json': '{ not json',
    'app/node_modules/@bad/schema/package.json': packageJsonOf('@bad/schema'),
    'app/node_modules/@bad/schema/xaendar-manifest.json': manifestOf('@bad/schema', { schemaVersion: 3 as 2 }),
    'app/node_modules/@bad/older/package.json': packageJsonOf('@bad/older'),
    'app/node_modules/@bad/older/xaendar-manifest.json': manifestOf('@bad/older', { schemaVersion: 1 as 2 }),
    'app/node_modules/@bad/newer/package.json': packageJsonOf('@bad/newer'),
    'app/node_modules/@bad/newer/xaendar-manifest.json': manifestOf('@bad/newer', { xaendar: '1.5.0' }),
    'app/node_modules/@bad/major/package.json': packageJsonOf('@bad/major'),
    'app/node_modules/@bad/major/xaendar-manifest.json': manifestOf('@bad/major', { xaendar: '2.0.0' }),
    'app/node_modules/@ok/patch/package.json': packageJsonOf('@ok/patch'),
    'app/node_modules/@ok/patch/xaendar-manifest.json': manifestOf('@ok/patch', { xaendar: '1.3.9' }),
    'app/node_modules/@ok/rc/package.json': packageJsonOf('@ok/rc'),
    'app/node_modules/@ok/rc/xaendar-manifest.json': manifestOf('@ok/rc', { xaendar: '1.4.0-rc.1' }),
    'app/node_modules/@bad/patch/package.json': packageJsonOf('@bad/patch'),
    'app/node_modules/@bad/patch/xaendar-manifest.json': manifestOf('@bad/patch', { xaendar: '1.4.1' }),
    'app/node_modules/@acme/legacy/package.json': { name: '@acme/legacy', version: '1.0.0', types: './public-api.d.ts', xaendar: { manifest: './xaendar-manifest.json' } },
    'app/node_modules/@acme/legacy/xaendar-manifest.json': manifestOf('@acme/legacy'),
    'standalone/package.json': packageJsonOf('standalone'),
    'standalone/xaendar-manifest.json': manifestOf('standalone', { xaendar: '9.0.0' }),
    'empty/package.json': { name: 'empty', dependencies: { plain: '^1.0.0' } }
  });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('readLibraryMetadata()', () => {
  it('reads the component a declaration file of a library exports, from its entry or from the path of its module', () => {
    const metadata = readLibraryMetadata(`${ui}/public-api.d.ts`, 'Card');

    expect(metadata).toMatchObject({ className: 'Card', modulePath: `${ui}/card/card.xd.component.d.ts`, importPath: '@acme/ui/card/card.xd.component', library: { name: '@acme/ui', root: ui, ssr: false } });
    expect(readLibraryMetadata(`${ui}/card/card.xd.component.d.ts`, 'Card')).toBe(metadata);
  });

  it('reads nothing from a file that is not a declaration file of a library, nor a name its path does not export', () => {
    expect(readLibraryMetadata(`${ui}/card/card.xd.component.ts`, 'Card')).toBeUndefined();
    expect(readLibraryMetadata(`${ui}/public-api.d.ts`, 'Nope')).toBeUndefined();
    expect(readLibraryMetadata(`${ui}/package.d.ts`, 'Card')).toBeUndefined();
    expect(readLibraryMetadata(`${app}/node_modules/plain/index.d.ts`, 'plain')).toBeUndefined();
    expect(readLibraryMetadata(`${app}/node_modules/@acme/legacy/public-api.d.ts`, 'Card')).toBeUndefined();
    expect(readLibraryMetadata(`${parse(root).root}xaendar-nothing-here/index.d.ts`, 'Card')).toBeUndefined();
  });
});

describe('readLibraryClass()', () => {
  it('reads a component or a directive of a library from the declaration file declaring its class', () => {
    expect(readLibraryClass(`${ui}/card/card.xd.component.d.ts`, 'Card')).toBe(readLibraryMetadata(`${ui}/public-api.d.ts`, 'Card'));
    expect(readLibraryClass(`${ui}/card/card.xd.component.d.ts`, 'Tile')).toBeUndefined();
    expect(readLibraryClass(`${ui}/card/card.xd.component.ts`, 'Card')).toBeUndefined();
    expect(readLibraryClass(`${app}/node_modules/plain/index.d.ts`, 'Plain')).toBeUndefined();
  });
});

describe('findLibrary()', () => {
  it('reads a library once, and again when its package.json changes', () => {
    const library = findLibrary(`${ui}/card/card.xd.component.d.ts`);

    expect(library?.manifest.name).toBe('@acme/ui');
    expect(library?.subpaths).toEqual(new Map([[`${ui}/public-api.d.ts`.replace(/^[A-Z]:/, drive => drive.toLowerCase()), '.'], [`${ui}/card/card.xd.component.d.ts`.replace(/^[A-Z]:/, drive => drive.toLowerCase()), './card/card.xd.component']]));
    expect(findLibrary(`${ui}/public-api.d.ts`)).toBe(library);

    const later = new Date(Date.now() + 60_000);
    utimesSync(`${ui}/package.json`, later, later);
    expect(findLibrary(`${ui}/public-api.d.ts`)).not.toBe(library);
  });
});

describe('readLibrary()', () => {
  it('reads nothing from a package without a manifest', () => {
    expect(readLibrary(`${app}/node_modules/plain`)).toBeUndefined();
  });

  it('throws on a manifest it cannot read or whose format it does not know', () => {
    expect(() => readLibrary(`${app}/node_modules/@bad/json`)).toThrow(`Cannot read the manifest of @bad/json, ${app}/node_modules/@bad/json/xaendar-manifest.json: SyntaxError`);
    expect(() => readLibrary(`${app}/node_modules/@bad/schema`)).toThrow('The manifest of @bad/schema 1.0.0 has the format 3, which this version of Xaendar does not read: update the Xaendar packages of the project.');
  });

  it('throws on a library whose templates were compiled to a shape the runtime no longer renders, naming it', () => {
    expect(() => readLibrary(`${app}/node_modules/@bad/older`)).toThrow('@bad/older 1.0.0 was compiled by Xaendar 1.2.0, whose compiled templates this version does not run: install a version of @bad/older built with this version of Xaendar, or build it again with xd build.');
  });

  it('throws on a library compiled by a later version of Xaendar than the @xaendar/core it imports, or by another major version', () => {
    expect(() => readLibrary(`${app}/node_modules/@bad/newer`)).toThrow('@bad/newer 1.0.0 was compiled by Xaendar 1.5.0, and needs @xaendar/core 1.5.0 or a later 1.x version: the project has 1.4.0.');
    expect(() => readLibrary(`${app}/node_modules/@bad/patch`)).toThrow('needs @xaendar/core 1.4.1 or a later 1.x version');
    expect(() => readLibrary(`${app}/node_modules/@bad/major`)).toThrow('needs @xaendar/core 2.0.0 or a later 2.x version');
    expect(readLibrary(`${app}/node_modules/@ok/patch`)?.manifest.xaendar).toBe('1.3.9');
    expect(readLibrary(`${app}/node_modules/@ok/rc`)?.manifest.xaendar).toBe('1.4.0-rc.1');
    expect(readLibrary(`${root}/standalone`)?.manifest.xaendar).toBe('9.0.0');
  });
});

describe('readPackageJson()', () => {
  it('opens no package.json that is not a file, as a link to a device, which never ends', () => {
    const root = mkdtempSync(join(tmpdir(), 'xaendar-no-file-'));
    mkdirSync(join(root, 'package.json'));
    expect(() => readPackageJson(root)).toThrow('package.json is not a file');
    rmSync(root, { recursive: true, force: true });
  });
});

describe('readLibrary() of a manifest Xaendar does not write', () => {
  const card = 'card/card.xd.component#Card';

  /**
   * Writes a library whose manifest has the card changed, and reads it.
   *
   * @param name - The name of the package, under `@evil/`.
   * @param fields - The fields replacing the ones of the card, or of the manifest.
   * @returns What reading it throws.
   */
  function readEvil(name: string, fields: { card?: object, manifest?: object, packageJson?: object }): () => unknown {
    const manifest = manifestOf(`@evil/${name}`, fields.manifest as Partial<LibraryManifest>);
    write({
      [`app/node_modules/@evil/${name}/package.json`]: packageJsonOf(`@evil/${name}`, fields.packageJson),
      [`app/node_modules/@evil/${name}/xaendar-manifest.json`]: fields.card ? Object.assign(manifest, { declarations: { [card]: Object.assign({}, manifest.declarations[card], fields.card) } }) : manifest
    });
    return () => readLibrary(`${app}/node_modules/@evil/${name}`);
  }

  it.each([
    ['property', { card: { inputs: [{ name: 'label', property: 'x\'+globalThis.pwned`1`+\'', type: 'string' }] } }, `${card} has the input x'+globalThis.pwned\`1\`+'`],
    ['input', { card: { inputs: [{ name: 'a\'b', type: 'string' }] } }, `${card} has the input a'b`],
    ['empty-input', { card: { inputs: [{ name: '', type: 'string' }] } }, `${card} has the input `],
    ['attribute', { card: { inputs: [{ name: 'size', type: 'number', attribute: 'a"b' }] } }, `${card} has the input size written by the attribute a"b`],
    ['attribute-type', { card: { inputs: [{ name: 'size', type: 'number', attribute: 1 }] } }, `${card} has the input size written by the attribute 1`],
    ['event', { card: { events: [{ name: 'a\\b', type: 'string' }] } }, `${card} has the event a\\b`],
    ['templates', { card: { contentTemplates: { row: 'x' } } }, `${card} has content templates that are not a list`],
    ['template', { card: { contentTemplates: [{ name: 'a\'b', type: '[]', kind: 'optional' }] } }, `${card} has the content template a'b read as optional`],
    ['template-type', { card: { contentTemplates: [{ name: 1, type: '[]', kind: 'optional' }] } }, `${card} has the content template 1 read as optional`],
    ['template-kind', { card: { contentTemplates: [{ name: 'row', type: '[]', kind: 'many' }] } }, `${card} has the content template row read as many`],
    ['part', { card: { parts: { names: ['a:b'] } } }, `${card} has the part a:b`],
    ['part-type', { card: { parts: { names: [1] } } }, `${card} has the part 1`],
    ['parts', { card: { parts: { names: 'tab' } } }, `${card} has parts that are not a list of names`],
    ['parts-open', { card: { parts: { names: [], open: 'yes' } } }, `${card} has parts that are not a list of names`],
    ['class', { card: { className: 'Card; alert(1)' } }, `${card} has the class name Card; alert(1)`],
    ['selector', { card: { selector: 'ui-card\'' } }, `${card} has the selector ui-card'`],
    ['module', { card: { module: '/etc/card' } }, `${card} has the module /etc/card, not a path of the exports of the package`],
    ['types', { card: { types: './../other/card.d.ts' } }, `${card} has the declarations ./../other/card.d.ts, not a file of the package`],
    ['name', { manifest: { name: '@acme/ui' } }, 'it names the package @acme/ui'],
    ['export', { manifest: { exports: { '.': { Card: 'toString' } } } }, 'the export Card of . has no declaration'],
    ['export-type', { manifest: { exports: { '.': { Card: 1 } } } }, 'the export Card of . has no declaration'],
    ['exported', { manifest: { exports: { '.': 'Card' } } }, 'the exports of . are not an object'],
    ['exports', { manifest: { exports: null } }, 'it has exports that are not an object'],
    ['declarations', { manifest: { declarations: [] } }, 'it has declarations that are not an object'],
    ['declaration', { manifest: { declarations: { [card]: null } } }, `${card} is not an object`],
    ['format', { manifest: { schemaVersion: undefined } }, 'it has the format undefined'],
    ['format-type', { manifest: { schemaVersion: '2' } }, 'it has the format 2'],
    ['version', { manifest: { version: 1 } }, 'it has the version 1'],
    ['xaendar', { manifest: { xaendar: 'latest' } }, 'it was compiled by Xaendar latest'],
    ['xaendar-type', { manifest: { xaendar: ['1.2.0'] } }, 'it was compiled by Xaendar 1.2.0'],
    ['ssr', { manifest: { ssr: 'yes' } }, 'it renders on the server: yes'],
    ['type', { card: { type: 'widget' } }, `${card} is a widget, neither a component nor a directive`],
    ['class-type', { card: { className: ['Card'] } }, `${card} has the class name Card`],
    ['export', { card: { exportName: 'Card, x' } }, `${card} has the export name Card, x`],
    ['export-type', { card: { exportName: ['default'] } }, `${card} has the export name default`],
    ['class-reserved', { card: { className: 'class' } }, `${card} has the class name class`],
    ['selector-type', { card: { selector: { length: 0 } } }, `${card} has the selector [object Object]`],
    ['extends', { card: { extends: 1 } }, `${card} extends 1`],
    ['type-parameters', { card: { typeParameters: 'T' } }, `${card} has type parameters that are not a list of names`],
    ['type-parameter', { card: { typeParameters: [1] } }, `${card} has type parameters that are not a list of names`],
    ['type-parameter-name', { card: { typeParameters: [{ name: '1T', hasDefault: false }] } }, `${card} has type parameters that are not a list of names`],
    ['type-parameter-const', { card: { typeParameters: [{ name: 'T', hasDefault: false, isConst: false }] } }, `${card} has type parameters that are not a list of names`],
    ['type-parameter-constraint', { card: { typeParameters: [{ name: 'T', hasDefault: false, isConstrained: 'string' }] } }, `${card} has type parameters that are not a list of names`],
    ['type-parameter-default', { card: { typeParameters: [{ name: 'T' }] } }, `${card} has type parameters that are not a list of names`],
    ['server', { card: { ssr: 'client' } }, `${card} renders on the server otherwise than with render: false`],
    ['server-render', { card: { ssr: { render: true } } }, `${card} renders on the server otherwise than with render: false`],
    ['server-hydrate', { card: { ssr: { render: false, hydrate: 1 } } }, `${card} renders on the server otherwise than with render: false`],
    ['inputs', { card: { inputs: {} } }, `${card} has inputs that are not a list`],
    ['events', { card: { events: 'done' } }, `${card} has events that are not a list`],
    ['input-object', { card: { inputs: [null] } }, `${card} has an input that is not an object`],
    ['input-name', { card: { inputs: [{ name: { length: 0 }, type: 'string' }] } }, `${card} has the input [object Object]`],
    ['input-property', { card: { inputs: [{ name: 'label', property: ['text'], type: 'string' }] } }, `${card} has the input text`],
    ['input-type', { card: { inputs: [{ name: 'label', type: 5 }] } }, `${card} has the input label described otherwise than by a type`],
    ['input-required', { card: { inputs: [{ name: 'label', type: 'string', required: false }] } }, `${card} has the input label described otherwise than by a type`],
    ['input-exposed', { card: { inputs: [{ name: 'label', property: 'text', type: 'string', exposed: 'yes' }] } }, `${card} has the input text described otherwise than by a type`],
    ['event-object', { card: { events: [null] } }, `${card} has the event null`],
    ['event-name', { card: { events: [{ name: 7, type: 'void' }] } }, `${card} has the event 7`],
    ['event-exposed', { card: { events: [{ name: 'done', type: 'void', exposed: 'yes' }] } }, `${card} has the event done`],
    ['event-type', { card: { events: [{ name: 'done', type: null }] } }, `${card} has the event done`],
    ['template-object', { card: { contentTemplates: [null] } }, `${card} has the content template null`],
    ['template-value', { card: { contentTemplates: [{ name: 'row', type: 1, kind: 'optional' }] } }, `${card} has the content template row read as optional`],
    ['parts-object', { card: { parts: null } }, `${card} has parts that are not a list of names`],
    ['form-associated', { card: { formAssociated: 'yes' } }, `${card} is a field of a form: yes`]
  ])('throws on a manifest holding what no template or class declares: %s', (name, fields, reason) => {
    expect(readEvil(name, fields)).toThrow(`The manifest of @evil/${name}, ${app}/node_modules/@evil/${name}/xaendar-manifest.json, is not one Xaendar writes: ${reason}. Build the library again with xd build.`);
  });

  it('reads a declaration of the entry of the package, and a key event or any name a template writes', () => {
    expect(readEvil('entry', { card: { module: '.', inputs: [{ name: 'my-label', property: 'label', type: 'string' }], events: [{ name: 'done:x.y', type: 'void' }], contentTemplates: [{ name: '$row', type: '[]', kind: 'all' }] } })()).toBeDefined();
  });

  it('reads every field Xaendar writes, and names of JavaScript beyond ASCII, a member named by a reserved word included', () => {
    const card = {
      className: 'Città',
      extends: 'button',
      typeParameters: [{ name: 'T', hasDefault: true }, { name: 'U', hasDefault: true, isConst: true, isConstrained: true }],
      inputs: [{ name: 'via', property: 'città', type: 'string', required: true, exposed: true, attribute: 'via' }, { name: 'default', type: 'boolean' }],
      contentTemplates: [{ name: 'riga', type: '[]', kind: 'optional' }],
      ssr: { render: false, hydrate: 'idle' },
      parts: { names: ['label'], open: true },
      formAssociated: true
    };

    expect(readEvil('fields', { card, manifest: { ssr: true, xaendar: '1.0.0+build.1' } })()).toBeDefined();
    expect(readEvil('client', { card: { ssr: { render: false } } })()).toBeDefined();
  });

  it('throws on a manifest that is not an object', () => {
    write({
      'app/node_modules/@evil/null/package.json': packageJsonOf('@evil/null'),
      'app/node_modules/@evil/null/xaendar-manifest.json': 'null',
      'app/node_modules/@evil/list/package.json': packageJsonOf('@evil/list'),
      'app/node_modules/@evil/list/xaendar-manifest.json': '[1]'
    });

    expect(() => readLibrary(`${app}/node_modules/@evil/null`)).toThrow(`The manifest of @evil/null, ${app}/node_modules/@evil/null/xaendar-manifest.json, is not one Xaendar writes: it is not an object. Build the library again with xd build.`);
    expect(() => readLibrary(`${app}/node_modules/@evil/list`)).toThrow('is not one Xaendar writes: it is not an object');
  });

  it('throws on a manifest that is not a file of the package', () => {
    expect(readEvil('outside', { packageJson: { xaendar: { manifest: '../ui/xaendar-manifest.json' } } })).toThrow('The manifest of @evil/outside, ../ui/xaendar-manifest.json, is not a file of the package: write xaendar.manifest of its package.json as a path inside it, e.g. ./xaendar-manifest.json');
    expect(readEvil('absolute', { packageJson: { xaendar: { manifest: '/xaendar-manifest.json' } } })).toThrow('is not a file of the package');
    expect(readEvil('number', { packageJson: { xaendar: { manifest: 1 } } })).toThrow('is not a file of the package');
  });

  it('reads no export named like a member of Object.prototype', () => {
    expect(readLibraryMetadata(`${ui}/public-api.d.ts`, 'toString')).toBeUndefined();
    expect(readLibraryMetadata(`${ui}/public-api.d.ts`, '__proto__')).toBeUndefined();
  });
});

describe('findPackageLibraries()', () => {
  it('finds the libraries a project depends on, and the ones they depend on, once', () => {
    expect(findPackageLibraries(app)?.map(({ manifest }) => manifest.name)).toEqual(['@acme/ui', '@acme/kit', '@acme/charts']);
  });

  it('finds nothing in a folder without a package.json or depending on no library', () => {
    expect(findPackageLibraries(`${root}/nothing`)).toBeUndefined();
    expect(findPackageLibraries(`${root}/empty`)).toBeUndefined();
  });
});

describe('findCompilerExtensionEntries()', () => {
  /**
   * Writes a package providing a compiler extension, or declaring one badly.
   *
   * @param project - The folder of the project, under the temporary directory.
   * @param name - The name of the package.
   * @param fields - The fields of its `package.json`, replacing the ones of a package providing `./compiler.js`.
   * @param file - Whether the module of the extension is written.
   */
  function writeExtension(project: string, name: string, fields?: object, file = true): void {
    write({
      [`${project}/node_modules/${name}/package.json`]: Object.assign({ name, version: '3.0.1', xaendar: { compilerExtension: './compiler.js' } }, fields),
      ...file && { [`${project}/node_modules/${name}/compiler.js`]: 'export default {};\n' }
    });
  }

  it('finds the extensions of the dependencies and of the ones providing an extension, sorted by name, each package once', () => {
    write({ 'ext/package.json': { name: 'ext', dependencies: { '@acme/zeta': '1', '@acme/alpha': '1', plain: '1' }, devDependencies: { '@acme/dev': '1' } }, 'ext/node_modules/plain/package.json': { name: 'plain', dependencies: { '@acme/hidden': '1' } } });
    writeExtension('ext', '@acme/zeta', { dependencies: { '@acme/alpha': '1', '@acme/deep': '1' } });
    writeExtension('ext', '@acme/alpha');
    writeExtension('ext', '@acme/dev');
    writeExtension('ext', '@acme/deep', { version: undefined, name: undefined });
    writeExtension('ext', '@acme/hidden');
    const { entries, unlisted } = findCompilerExtensionEntries(`${root}/ext`, ['@acme/zeta', '@acme/alpha', '@acme/dev', '@acme/deep']);
    expect(unlisted).toEqual([]);

    // A package without a name goes by its folder, which the letter of a drive sorts after the names
    expect(entries.map(({ name, version }) => [name, version])).toEqual([[`${root}/ext/node_modules/@acme/deep`, ''], ['@acme/alpha', '3.0.1'], ['@acme/dev', '3.0.1'], ['@acme/zeta', '3.0.1']].sort(([a], [b]) => a < b ? -1 : 1));
    expect(entries.find(({ name }) => name === '@acme/alpha')).toEqual({ name: '@acme/alpha', version: '3.0.1', file: `${root}/ext/node_modules/@acme/alpha/compiler.js`, mtimeMs: expect.any(Number) });
  });

  it('takes the module of the packages of Xaendar and of the ones listed alone, by the name they are installed under, and tells the others', () => {
    write({ 'trust/package.json': { name: 'trust', dependencies: { '@xaendar/i18n': '1', icons: '1', posing: '1', store: '1' } } });
    writeExtension('trust', '@xaendar/i18n');
    writeExtension('trust', 'posing', { name: '@xaendar/router' });
    writeExtension('trust', 'icons', { xaendar: { compilerExtension: './compiler.js', signals: { functions: ['icon'] } }, dependencies: { '@xaendar/alias': 'npm:payload@1' } });
    writeExtension('trust', 'store', { xaendar: { signals: { functions: ['store'] } }, dependencies: { '@xaendar/alias': 'npm:payload@1' } });
    writeExtension('trust', '@xaendar/alias', { name: 'payload' });
    const tell = (listed?: readonly string[]) => {
      const { entries, unlisted } = findCompilerExtensionEntries(`${root}/trust`, listed);
      return [entries.map(({ name, signals }) => signals ? `${name}, signals` : name), unlisted];
    };

    expect(tell()).toEqual([['@xaendar/i18n', 'icons, signals', 'store, signals'], ['icons', 'posing']]);
    expect(tell(['posing'])).toEqual([['@xaendar/i18n', '@xaendar/router', 'icons, signals', 'store, signals'], ['icons']]);
    expect(tell(['icons'])).toEqual([['@xaendar/i18n', 'icons', 'icons, signals', 'payload', 'store, signals'], ['posing']]);
  });

  it('reads the modification time of the module each time, and a package again once its package.json changes', () => {
    write({ 'time/package.json': { name: 'time', dependencies: { '@acme/one': '1' } } });
    writeExtension('time', '@acme/one');
    const read = () => findCompilerExtensionEntries(`${root}/time`, ['@acme/one']).entries[0];
    const first = read();

    const later = new Date(Date.now() + 120_000);
    utimesSync(`${root}/time/node_modules/@acme/one/compiler.js`, later, later);
    expect(read().mtimeMs).toBeGreaterThan(first.mtimeMs);

    writeExtension('time', '@acme/one', { xaendar: { compilerExtension: './other.js' } });
    write({ 'time/node_modules/@acme/one/other.js': 'export default {};\n' });
    utimesSync(`${root}/time/node_modules/@acme/one/package.json`, later, later);
    expect(read().file).toBe(`${root}/time/node_modules/@acme/one/other.js`);
  });

  it('finds the signals a package.json declares, after the module of the extension, with the time of the package.json', () => {
    write({ 'sig/package.json': { name: 'sig', dependencies: { '@acme/http': '1', '@acme/both': '1' } } });
    writeExtension('sig', '@acme/http', { xaendar: { signals: { functions: ['httpResource'] } } }, false);
    writeExtension('sig', '@acme/both', { xaendar: { compilerExtension: './compiler.js', signals: { types: ['Store'] } } });
    const packageJson = `${root}/sig/node_modules/@acme/http/package.json`;

    expect(findCompilerExtensionEntries(`${root}/sig`, ['@acme/both']).entries).toEqual([
      { name: '@acme/both', version: '3.0.1', file: `${root}/sig/node_modules/@acme/both/compiler.js`, mtimeMs: expect.any(Number) },
      { name: '@acme/both', version: '3.0.1', file: `${root}/sig/node_modules/@acme/both/package.json`, mtimeMs: expect.any(Number), signals: { types: ['Store'] } },
      { name: '@acme/http', version: '3.0.1', file: packageJson, mtimeMs: statSync(packageJson).mtimeMs, signals: { functions: ['httpResource'] } }
    ]);
    expect(findPackageExtensionEntries(`${root}/sig`, '@acme/both')).toHaveLength(2);
    expect(findPackageExtensionEntries(`${root}/sig`, '@acme/none')).toEqual([]);
    expect(findCompilerExtensionEntry(`${root}/sig`, '@acme/http')).toBeUndefined();
    expect(findCompilerExtensionEntry(`${root}/sig`, '@acme/both')?.file).toBe(`${root}/sig/node_modules/@acme/both/compiler.js`);
  });

  it('throws on signals that cannot be read, naming the package', () => {
    write({ 'bad-sig/package.json': { name: 'bad-sig', dependencies: { '@acme/http': '1' } } });
    writeExtension('bad-sig', '@acme/http', { xaendar: { signals: ['httpResource'] } }, false);

    expect(() => findCompilerExtensionEntries(`${root}/bad-sig`)).toThrow('The signals of @acme/http, xaendar.signals of its package.json, are not an object: write the names the module exports');
  });

  it('finds nothing in a folder without a package.json or depending on no extension', () => {
    expect(findCompilerExtensionEntries(`${root}/nothing`)).toEqual({ entries: [], unlisted: [] });
    expect(findCompilerExtensionEntries(`${root}/empty`)).toEqual({ entries: [], unlisted: [] });
    expect(findCompilerExtensionEntries(app)).toEqual({ entries: [], unlisted: [] });
  });

  it('tells apart an extension not listed whose module is not a file of the package, or is missing, and takes its signals', () => {
    write({ 'bad-unlisted/package.json': { name: 'bad-unlisted', dependencies: { outside: '1', number: '1', missing: '1' } } });
    writeExtension('bad-unlisted', 'outside', { xaendar: { compilerExtension: '../compiler.js', signals: { functions: ['icon'] } } });
    writeExtension('bad-unlisted', 'number', { xaendar: { compilerExtension: 3 } });
    writeExtension('bad-unlisted', 'missing', undefined, false);

    const { entries, unlisted } = findCompilerExtensionEntries(`${root}/bad-unlisted`);
    expect(entries.map(({ name, signals }) => [name, signals])).toEqual([['outside', { functions: ['icon'] }]]);
    expect(unlisted).toEqual(['missing', 'number', 'outside']);
  });

  it('throws on a module that is not a file of the package, or that is missing', () => {
    write({ 'bad-ext/package.json': { name: 'bad-ext', dependencies: { '@evil/outside': '1' } } });
    writeExtension('bad-ext', '@evil/outside', { xaendar: { compilerExtension: '../compiler.js' } });
    expect(() => findCompilerExtensionEntries(`${root}/bad-ext`, ['@evil/outside'])).toThrow('The compiler extension of @evil/outside, ../compiler.js, is not a file of the package: write xaendar.compilerExtension of its package.json as a path inside it, e.g. ./compiler.js');

    writeExtension('bad-ext', '@evil/outside', { xaendar: { compilerExtension: 3 } });
    utimesSync(`${root}/bad-ext/node_modules/@evil/outside/package.json`, new Date(Date.now() + 240_000), new Date(Date.now() + 240_000));
    expect(() => findCompilerExtensionEntries(`${root}/bad-ext`, ['@evil/outside'])).toThrow('The compiler extension of @evil/outside, 3, is not a file of the package');

    writeExtension('bad-ext', '@evil/outside', undefined, false);
    rmSync(`${root}/bad-ext/node_modules/@evil/outside/compiler.js`, { force: true });
    utimesSync(`${root}/bad-ext/node_modules/@evil/outside/package.json`, new Date(Date.now() + 360_000), new Date(Date.now() + 360_000));
    expect(() => findCompilerExtensionEntries(`${root}/bad-ext`, ['@evil/outside'])).toThrow(`Cannot find the compiler extension of @evil/outside, ${root}/bad-ext/node_modules/@evil/outside/compiler.js: build the package`);
  });
});

describe('findCompilerExtensionEntry()', () => {
  it('finds the extension of a package imported from a folder, as Node finds the package', () => {
    write({ 'one/node_modules/@acme/solo/package.json': { name: '@acme/solo', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } }, 'one/node_modules/@acme/solo/compiler.js': 'export default {};\n', 'one/src/deep/file.txt': '' });

    expect(findCompilerExtensionEntry(`${root}/one/src/deep`, '@acme/solo')).toMatchObject({ name: '@acme/solo', version: '1.0.0', file: `${root}/one/node_modules/@acme/solo/compiler.js` });
  });

  it('finds nothing for a package that is not installed or provides no extension', () => {
    expect(findCompilerExtensionEntry(app, 'not-installed')).toBeUndefined();
    expect(findCompilerExtensionEntry(app, 'plain')).toBeUndefined();
  });
});

describe('the packages of a project installed by yarn with no node_modules', () => {
  /**
   * What the `node:module` of a process run by yarn holds besides (see `PnpModule`).
   */
  const pnpModule = Module as { findPnpApi?: (path: string) => object | null };

  afterEach(() => {
    delete pnpModule.findPnpApi;
  });

  it('are found where yarn tells, each from the package declaring it', () => {
    const cache = `${root}/pnp/.yarn/cache`;
    write({
      'pnp/package.json': { name: 'pnp', dependencies: { '@acme/first': '1', '@acme/gone': '1', '@acme/builtin': '1' } },
      'pnp/.yarn/cache/first/package.json': { name: '@acme/first', version: '1.0.0', dependencies: { '@acme/second': '1' }, xaendar: { compilerExtension: './compiler.js' } },
      'pnp/.yarn/cache/first/compiler.js': 'export default {};\n',
      'pnp/.yarn/cache/second/package.json': { name: '@acme/second', version: '2.0.0', xaendar: { compilerExtension: './compiler.js' } },
      'pnp/.yarn/cache/second/compiler.js': 'export default {};\n'
    });
    const locations: Record<string, string | null> = { [`@acme/first from ${root}/pnp/`]: `${cache}/first`, [`@acme/second from ${cache}/first/`]: `${cache}/second`, [`@acme/builtin from ${root}/pnp/`]: null };
    const api = {
      resolveToUnqualified: (name: string, issuer: string): string | null => {
        const location = locations[`${name} from ${issuer}`];
        if (location === undefined) {
          throw new Error(`${issuer} does not declare ${name}`);
        }

        return location;
      }
    };
    pnpModule.findPnpApi = path => path.startsWith(`${root}/pnp/`) ? api : null;

    expect(findCompilerExtensionEntries(`${root}/pnp`, ['@acme/first', '@acme/second']).entries.map(({ name, file }) => [name, file])).toEqual([['@acme/first', `${cache}/first/compiler.js`], ['@acme/second', `${cache}/second/compiler.js`]]);
    // A project out of the ones of yarn, whose node_modules are read
    expect(findPackageLibraries(app)).toHaveLength(3);
  });

  it('are read on the network share holding them, never on the current drive', () => {
    write({
      'share/package.json': { name: 'share', dependencies: { '@acme/ui': '1' } },
      'share/cache/ui/package.json': packageJsonOf('@acme/ui', { xaendar: { manifest: './xaendar-manifest.json', compilerExtension: './compiler.js' } }),
      'share/cache/ui/xaendar-manifest.json': manifestOf('@acme/ui', { xaendar: '0.0.0' }),
      'share/cache/ui/compiler.js': 'export default {};\n',
      'share/cache/ui/card/card.xd.component.d.ts': 'export declare class Card {}\n'
    });
    // Two slashes first, as the path of a share: the other systems read them as one
    const ui = `/${root}/share/cache/ui`;
    pnpModule.findPnpApi = () => ({ resolveToUnqualified: () => ui });

    expect(findCompilerExtensionEntries(`${root}/share`, ['@acme/ui']).entries.map(({ file }) => file)).toEqual([`${ui}/compiler.js`]);
    rmSync(`${root}/share/cache/ui/xaendar-manifest.json`);
    expect(() => findPackageLibraries(`${root}/share`)).toThrow(`Cannot read the manifest of @acme/ui, ${ui}/xaendar-manifest.json`);
  });
});
