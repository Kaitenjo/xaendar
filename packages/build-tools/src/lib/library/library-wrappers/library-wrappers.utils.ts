import { toPascalCase } from '@xaendar/common';
import { toModelChangeEvent } from '@xaendar/internals';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { CustomElementsManifestField } from '../../types/custom-elements-manifest/custom-elements-manifest-field.type';
import type { CustomElementsManifest } from '../../types/custom-elements-manifest/custom-elements-manifest.type';
import type { ElementWrapperInput } from '../../types/element-wrapper-input.type';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import type { FormAttribute } from '../../types/form-attribute.type';
import type { GeneratedModule } from '../../types/generated-module.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import type { LibraryWrapper } from '../../types/library-wrapper.type';
import { ANGULAR_RUNTIME, createAngularDirective } from '../library-angular/library-angular.utils';
import { VUE_DECLARATIONS } from '../library-element-types/library-element-types.utils';
import { createVueComponent, VUE_RUNTIME } from '../library-vue/library-vue.utils';
import { toDocText } from '../library-wrapper-code/library-wrapper-code.utils';
import { LIFECYCLE_MODULE } from '../library-wrapper-lifecycle/library-wrapper-lifecycle.utils';

/**
 * The folder of the package holding the wrappers, a folder for each framework, and the modules defining the elements.
 */
const WRAPPERS_FOLDER = 'xaendar-wrappers';

/**
 * The `imports` of the package leading the wrappers to the modules defining their elements.
 *
 * N.B. Deliberate: a browser imports the element with its wrapper, so that it is defined before the framework renders
 * it, and anything else (Node, a server on the edge, a test runner) imports it only where custom elements exist, since
 * the class extends `HTMLElement`, which no server has. Do not tell the server by the `node` condition: the test
 * runners resolve it too, with a DOM the elements must be defined in.
 */
const ELEMENT_IMPORTS: Readonly<Record<string, unknown>> = {
  '#xaendar-elements/*': { browser: `./${WRAPPERS_FOLDER}/elements/*.js`, default: `./${WRAPPERS_FOLDER}/elements/server/*.js` }
};

/**
 * The packages the wrappers of each framework import, optional peers: an application using another one installs none.
 */
const WRAPPER_PEERS: Readonly<Record<LibraryWrapper, Readonly<Record<string, string>>>> = {
  angular: { '@angular/core': '>=18.0.0' },
  vue: { vue: '>=3.4.0' }
};

/**
 * The package holding what a form of Angular binds an element through, imported only by the elements with a form model.
 */
const ANGULAR_FORMS_PEER: Readonly<Record<string, string>> = { '@angular/forms': '>=18.0.0' };

/**
 * The declarations of the types of the values and of the events of the elements, which the wrappers of every framework
 * read: what a host directive of the component exposes is not typed by its class.
 */
const TYPES_DECLARATIONS = `import type { ElementEventMap, InputSignal } from '@xaendar/core';

/**
 * The value an input of an element accepts.
 */
export type InputValue<Element, Name extends string> = Name extends keyof Element ? Element[Name] extends InputSignal<unknown, infer Value> ? Value : any : any;

/**
 * An event of an element, as its listeners receive it.
 */
export type EventOf<Element, Name extends string> = Name extends keyof ElementEventMap<Element> ? ElementEventMap<Element>[Name] : CustomEvent;
`;

/**
 * A literal a wrapper may write as code: a string without escapes, a number, a boolean, an empty array or object. The
 * default of a JSDoc (`@default`) may be any text.
 */
const LITERAL = /^(?:'[^'\\\n]*'|"[^"\\\n]*"|-?\d+(?:\.\d+)?|true|false|\[\]|\{\})$/;

/**
 * The attributes a field of a form is disabled, named and given to a form by.
 */
const FORM_ATTRIBUTES: readonly FormAttribute[] = ['disabled', 'name', 'form'];

/**
 * Collects what the wrappers of the elements of a library are written from: the inputs and the events of the metadata,
 * with their JSDoc and the types of their values from the Custom Elements Manifest.
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param elements - The elements of the library.
 * @param manifest - Its Custom Elements Manifest.
 * @param formFields - The tags of the elements the browser takes for fields of a form (see `collectFormFields`).
 * @returns The wrappers, in the order of the elements.
 */
export function collectElementWrappers(analysis: LibraryAnalysis, elements: readonly LibraryElement[], manifest: CustomElementsManifest, formFields: ReadonlySet<string>): ElementWrapper[] {
  const declarations = new Map(manifest.modules.flatMap(module => module.declarations).map(declaration => [declaration.tagName, declaration]));
  const names = new Set<string>();
  return elements.map(({ selector, module, className, local, type }) => {
    const { properties, events } = analysis.declarations.get(`${module}#${className}`)!;
    const declaration = declarations.get(selector)!;
    const fields = declaration.members?.filter(member => member.kind === 'field') ?? [];
    const changes = new Set<string>();
    // The fields follow the order of the properties
    const inputs = Array.from(properties.entries(), ([key, { required }], index): ElementWrapperInput => {
      const field = fields[index];
      const change = toModelChangeEvent(key);
      const isModel = events.has(change);
      isModel && changes.add(change);
      return { name: field.name, doc: toDocText(field), required, boolean: isBoolean(field), ...(isModel && { change }) };
    });
    // A tag may hold characters an identifier refuses, and two may differ only by a hyphen
    const pascal = toPascalCase(selector).replace(/[^\p{ID_Continue}]/gu, '');
    let name = pascal;
    for (let index = 2; names.has(name); index++) {
      name = `${pascal}${index}`;
    }

    names.add(name);
    return {
      name,
      selector,
      module,
      className,
      type: `_Element${type.slice(local.length)}`,
      doc: toDocText(declaration),
      inputs,
      events: (declaration.events ?? []).filter(({ name }) => !changes.has(name)).map(event => ({ name: event.name, doc: toDocText(event) })),
      ...readForm(inputs, fields),
      ...(formFields.has(selector) && { formAttributes: FORM_ATTRIBUTES.filter(attribute => !inputs.some(input => input.name === attribute)) })
    };
  });
}

/**
 * Tells whether an input holds a boolean, or none.
 *
 * @param field - The input, in the Custom Elements Manifest.
 * @returns `true` when it does.
 */
function isBoolean({ type }: CustomElementsManifestField): boolean {
  const members = type?.text.split(' | ').filter(member => member !== 'null' && member !== 'undefined');
  return members?.length === 1 && members[0] === 'boolean';
}

/**
 * Finds the model of an element a form binds: `value`, else `checked`.
 *
 * @param inputs - The inputs of the element.
 * @param fields - The inputs, in the Custom Elements Manifest.
 * @returns The model and the value a form resetting it writes, nothing when the element has none.
 */
function readForm(inputs: readonly ElementWrapperInput[], fields: readonly CustomElementsManifestField[]): Pick<ElementWrapper, 'form' | 'formEmpty'> {
  const form = ['value', 'checked'].map(name => inputs.find(input => input.name === name && input.change !== undefined)).find(input => input);
  if (!form) {
    return {};
  }

  const { default: value, type } = fields.find(({ name }) => name === form.name)!;
  const isEmptyLiteral = value !== undefined && LITERAL.test(value) && !type?.text.split(' | ').includes('null');
  return { form, ...(isEmptyLiteral && { formEmpty: value }) };
}

/**
 * Writes the wrappers of the elements of a library for the frameworks it lists: for each element, a module importing it
 * and exporting its Angular directive or its Vue component, tree-shaken alone, and an index exporting them all, which
 * the package exports as `./angular` and `./vue`.
 *
 * @param outDir - The folder of the package.
 * @param wrappers - The wrappers (see {@link collectElementWrappers}).
 * @param frameworks - The frameworks.
 * @returns A promise resolving once the files are written.
 */
export async function writeLibraryWrappers(outDir: string, wrappers: readonly ElementWrapper[], frameworks: readonly LibraryWrapper[]): Promise<void> {
  /*
    The signals must exist before the classes of the elements are evaluated, and the application may have loaded them: a
    second call would turn its dev mode off. An element with `id="Signal"` is no property of the global object's own
  */
  const files: Record<string, string> = {
    'types.d.ts': TYPES_DECLARATIONS,
    'lifecycle.js': LIFECYCLE_MODULE,
    'signals.js': 'import { loadSignals } from \'@xaendar/signals\';\n\nObject.hasOwn(globalThis, \'Signal\') || loadSignals();\n'
  };
  for (let i = 0; i < wrappers.length; i++) {
    const { selector, module } = wrappers[i];
    files[`elements/${selector}.js`] = `import '../signals.js';\nimport '../../${module}.js';\n`;
    files[`elements/server/${selector}.js`] = `import '../../signals.js';\n\nif (typeof customElements !== 'undefined') {\n  import('../../../${module}.js');\n}\n`;
  }

  for (let i = 0; i < frameworks.length; i++) {
    const framework = frameworks[i];
    const create = framework === 'angular' ? createAngularDirective : createVueComponent;
    addModule(files, `${framework}/runtime`, framework === 'angular' ? ANGULAR_RUNTIME : VUE_RUNTIME);
    for (let j = 0; j < wrappers.length; j++) {
      addModule(files, `${framework}/${wrappers[j].selector}`, create(wrappers[j]));
    }

    const index = wrappers.map(({ name, selector }) => `export { ${name} } from './${selector}.js';\n`).join('');
    // The types of the tags in the templates of Vue stay under the path they have without the wrappers
    addModule(files, `${framework}/index`, { js: index, dts: framework === 'vue' ? `import type {} from '../../${VUE_DECLARATIONS.replace('.d.ts', '.js')}';\n${index}` : index });
  }

  for (const [path, content] of Object.entries(files)) {
    const file = `${outDir}/${WRAPPERS_FOLDER}/${path}`;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content, 'utf-8');
  }
}

/**
 * Adds the code and the declarations of a module to the files to write.
 *
 * @param files - The files, by path.
 * @param path - The path of the module, without extension.
 * @param module - The module.
 */
function addModule(files: Record<string, string>, path: string, { js, dts }: GeneratedModule): void {
  files[`${path}.js`] = js;
  files[`${path}.d.ts`] = dts;
}

/**
 * Adds the wrappers of a library to the `package.json` of its package: their paths in the `exports`, the `imports`
 * leading to the elements, the modules defining the elements among the side effects, and the frameworks among the
 * optional peer dependencies.
 *
 * @param packageJson - The `package.json` of the package, changed in place.
 * @param wrappers - The wrappers.
 * @param frameworks - The frameworks.
 */
export function addWrappersToPackageJson(packageJson: LibraryPackageJson, wrappers: readonly ElementWrapper[], frameworks: readonly LibraryWrapper[]): void {
  const peers: Record<string, string> = {};
  const exports = packageJson.exports as Record<string, unknown>;
  for (let i = 0; i < frameworks.length; i++) {
    const path = `./${WRAPPERS_FOLDER}/${frameworks[i]}/index`;
    exports[`./${frameworks[i]}`] = { types: `${path}.d.ts`, default: `${path}.js` };
    Object.assign(peers, WRAPPER_PEERS[frameworks[i]], frameworks[i] === 'angular' && wrappers.some(({ form }) => form) && ANGULAR_FORMS_PEER);
  }

  packageJson.imports = Object.assign({}, packageJson.imports, ELEMENT_IMPORTS);
  packageJson.sideEffects = (packageJson.sideEffects as string[]).concat(`./${WRAPPERS_FOLDER}/signals.js`, `./${WRAPPERS_FOLDER}/elements/*.js`, `./${WRAPPERS_FOLDER}/elements/server/*.js`);
  const optional = Object.fromEntries(Object.keys(peers).map(name => [name, { optional: true }]));
  // What the library declares itself wins
  packageJson.peerDependencies = Object.assign(peers, packageJson.peerDependencies);
  packageJson.peerDependenciesMeta = Object.assign(optional, packageJson.peerDependenciesMeta);
}
