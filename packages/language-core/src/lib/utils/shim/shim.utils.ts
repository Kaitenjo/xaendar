import type { TypeCheckResult } from '@xaendar/compiler';
import { dirname } from 'node:path';
import { type ProjectLanguageService, upsertVirtualFile } from '../../language-service/language-service';
import type { ShimClass } from '../../types/shim-class.type';
import { toModulePath } from '../module-path/module-path.utils';

/**
 * Builds the type-check shim source for a component and upserts it into the
 * language service's virtual filesystem so the LanguageServiceHost picks it up.
 *
 * @param componentData - Map from each involved component file's absolute
 *   path to the classes it declares, with the names it exports them as.
 * @param typecheckBody - The compiler's `TypeCheckResult` whose `text` supplies
 *   the fictitious-TS type-check body to wrap.
 * @param project - The language service of the project the shim belongs to, the default one if not given.
 * @param name - The name of the shim, written in its suffix (`.__typecheck__.ts` by default): a template can have
 *   several shims, e.g. one for its current version and one for the version a completion is asked on. The shim is
 *   named after the first component file and its first class, `foo.component.ts.Foo.__typecheck__.ts`.
 * @returns The shim's full source, its path, the line offset at which the
 *   type-check body starts, and the collected class names.
 */
export function createShim(componentData: ReadonlyMap<string, readonly ShimClass[]>, typecheckBody: TypeCheckResult, project?: ProjectLanguageService, name = 'typecheck'): { code: string, bodyLineOffset: number, path: string, classNames: string[] } {
  const entries = Array.from(componentData.entries());
  // Named after the first class too: the components a file declares each have their template, so each its shim
  const [[firstPath, [firstClass]]] = entries;
  const shimPath = `${firstPath}.${firstClass.name}.__${name}__.ts`;
  const shim = buildTypecheckShim(entries, shimPath, typecheckBody.text);
  project ? project.upsertVirtualFile(shimPath, shim.code) : upsertVirtualFile(shimPath, shim.code);
  return shim;
}

/**
 * Wraps the compiler's fictitious type-check body with the import of the
 * real component class and the `declare const root` binding, so the shim
 * type-checks the DSL expressions against the actual class members.
 *
 * The shim is generated as a sibling of the first component file (same
 * directory, named after its first class, `.__typecheck__.ts` suffix) and imports each component by its
 * path relative to it, so that the imports resolve via the
 * LanguageServiceHost's standard module resolution against the real
 * filesystem, also for components of other folders sharing the template.
 *
 * @param componentData - The component files, with the classes they declare and the names they export them as.
 * @param shimPath - The path of the shim.
 * @param body - The fictitious-TS type-check body produced by the compiler
 *   (the `function typeCheck() {...}` blocks and friends).
 * @returns The full shim source, ready to be passed to `updateVirtualFile`.
 */
function buildTypecheckShim(componentData: [string, readonly ShimClass[]][], shimPath: string, body: string): { code: string, bodyLineOffset: number, path: string, classNames: string[] } {
  const prefixLinesLength = componentData.length + 3;
  const prefixLines = new Array<string>(prefixLinesLength).fill(''); 
  const classNames = new Array<string>();

  for (let i = 0; i < componentData.length; i++) {
    const [path, classes] = componentData[i];
    const specifiers = new Array<string>(classes.length);
    for (let j = 0; j < classes.length; j++) {
      const { name, exportName } = classes[j];
      classNames.push(name);
      // A default export, or one renaming the class, is imported under the name of the class
      specifiers[j] = exportName === name ? name : `${exportName} as ${name}`;
    }

    // A template can be shared by components of other folders: each is imported by its path relative to the shim
    prefixLines[i] = `import { ${specifiers.join(', ')} } from '${toModulePath(dirname(shimPath), path)}';`
  }
  /*
    A generic class cannot be named without its type arguments: its instance type is read from its constructor, where
    each type parameter is its constraint (`unknown` without one), so the template of a generic component compiles
  */
  prefixLines[prefixLinesLength - 2] = `declare const root: ${classNames.map(className => `InstanceType<typeof ${className}>`).join(' & ')};`

  return {
    code: [...prefixLines, body].join('\n'),
    bodyLineOffset: prefixLinesLength,
    path: shimPath,
    classNames
  };
}