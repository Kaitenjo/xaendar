import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import { analyzeLibrary, createLibraryProgram } from '../library-analysis/library-analysis.utils';
import { collectLibraryElements } from '../library-element-types/library-element-types.utils';
import { collectFormFields } from './library-form-fields.utils';

// Each case checks the types of a project of its own, slow on a loaded machine
vi.setConfig({ testTimeout: 60000 });

/**
 * Temporary directory holding the fixture library.
 */
let root: string;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-form-fields-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * The files of a library whose elements are the given classes, the packages they import included.
 *
 * @param classes - The class of each element, `Element` in its text, by tag, with its decorator.
 * @returns The files, by path relative to the folder of the library.
 */
function toFiles(classes: Record<string, string>): Record<string, string> {
  return {
    'tsconfig.json': JSON.stringify({ compilerOptions: { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true }, include: ['src/**/*.ts'] }),
    'node_modules/@xaendar/core/package.json': '{ "name": "@xaendar/core", "types": "index.d.ts" }',
    'node_modules/@xaendar/core/index.d.ts': 'export declare class CustomElement { onInit?(): void; }\nexport declare class CustomDirective { onInit?(): void; }\nexport declare const WebComponent: any;\n',
    'node_modules/@xaendar/forms/package.json': '{ "name": "@xaendar/forms", "types": "index.d.ts" }',
    'node_modules/@xaendar/forms/index.d.ts': 'import { CustomDirective } from \'@xaendar/core\';\nexport declare class FormAssociatedDirective extends CustomDirective { formDisabledCallback(disabled: boolean): void; }\nexport declare class OtherDirective extends CustomDirective {}\n',
    'src/element.html': '<p></p>',
    'src/public-api.ts': Object.keys(classes).map(selector => `export * from './${selector}';`).join('\n'),
    'src/base.ts': 'import { CustomElement } from \'@xaendar/core\';\nexport class StaticBase extends CustomElement { static formAssociated = true; }\nexport const mixin = (Base: any): any => Base;\n',
    ...Object.fromEntries(Object.entries(classes).map(([selector, text], index) => [`src/${selector}.ts`, `import { CustomElement, WebComponent } from '@xaendar/core';\nimport { FormAssociatedDirective, OtherDirective } from '@xaendar/forms';\nimport { mixin, StaticBase } from './base';\n${text.replace('Element', `Element${index}`)}\n`]))
  };
}

describe('collectFormFields()', () => {
  it('finds the elements a host directive, a static field or an ancestor makes fields of a form', async () => {
    const files = toFiles({
      'ui-class': '@WebComponent({ selector: \'ui-class\', templateUrl: \'./element.html\', hostDirectives: [OtherDirective, FormAssociatedDirective] }) export class Element extends CustomElement {}',
      'ui-object': '@WebComponent({ selector: \'ui-object\', templateUrl: \'./element.html\', hostDirectives: ([{ directive: FormAssociatedDirective, events: [] }] as const) }) export class Element extends CustomElement {}',
      'ui-static': '@WebComponent({ selector: \'ui-static\', templateUrl: \'./element.html\' }) export class Element extends CustomElement { static formAssociated = true; }',
      'ui-getter': '@WebComponent({ selector: \'ui-getter\', templateUrl: \'./element.html\' }) export class Element extends CustomElement { static get formAssociated(): boolean { return true; } }',
      'ui-static-parent': '@WebComponent({ selector: \'ui-static-parent\', templateUrl: \'./element.html\' }) export class Element extends StaticBase {}',
      'ui-decorated-parent': '@WebComponent({ selector: \'ui-decorated-parent\', templateUrl: \'./element.html\' }) export class Element extends Decorated {}\n@WebComponent({ selector: \'ui-parent\', templateUrl: \'./element.html\', hostDirectives: [FormAssociatedDirective] }) class Decorated extends CustomElement {}',
      'ui-other': '@WebComponent({ selector: \'ui-other\', templateUrl: \'./element.html\', hostDirectives: [OtherDirective] }) export class Element extends CustomElement { static formAssociated = false; }',
      'ui-mixin': '@WebComponent({ selector: \'ui-mixin\', templateUrl: \'./element.html\' }) export class Element extends mixin(CustomElement) {}',
      'ui-plain': 'const sealed = (klass: unknown, context: unknown) => undefined;\nconst named = () => sealed;\n@sealed @named() @WebComponent({ selector: \'ui-plain\', templateUrl: \'./element.html\' }) export class Element extends CustomElement {}'
    });
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(`${root}/${path}`), { recursive: true });
      writeFileSync(`${root}/${path}`, content);
    }

    const library = { name: '@acme/ui', root, entry: `${root}/src/public-api.ts`, ssr: false, customElements: [] };
    const program = createLibraryProgram(library, `${root}/dist`);
    const analysis = await analyzeLibrary(library, program);

    expect(Array.from(collectFormFields(analysis, collectLibraryElements(analysis)!, program)).sort()).toEqual(['ui-class', 'ui-decorated-parent', 'ui-getter', 'ui-object', 'ui-static', 'ui-static-parent']);
  });
});
