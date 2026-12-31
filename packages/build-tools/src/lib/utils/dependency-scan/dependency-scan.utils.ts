import { ASTNodeType, extractComponentsMetadataFromSourceFile, parseTemplate, readLibraryMetadata } from '@xaendar/compiler';
import { getRuntimeImports } from '@xaendar/compiler/extension';
import { resolveModule } from '@xaendar/language-core';
import { dirname, posix } from 'node:path';
import { createSourceFile, ScriptTarget } from 'typescript';
import type { Rolldown } from 'vite';
import { COMPONENT_TS_FILE_RE } from '../../costants/component-filename-regex';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { resolvePosixPath, toPosixPath } from '../path/path.utils';

/**
 * Creates the plugin of the search Vite makes, when the dev server starts, for the packages to optimize: it follows the
 * imports of the scripts, and this one adds to the ones of a component the modules its templates import. A package only
 * they lead to would be found once the page runs, and optimizing it then reloads the page.
 *
 * N.B. Deliberate: not `optimizeDeps.entries` with every component, which would prepare the packages of the files no page
 * loads, and would miss what the templates import themselves (a directive, a function).
 *
 * @param state - The shared plugin state, read as the templates are: its options are complete once the search starts.
 * @returns The plugin, for the `rolldownOptions` of `optimizeDeps`.
 */
export function createDependencyScanPlugin(state: Pick<XaendarPluginState, 'host' | 'compilerOptions' | 'extensions'>): Rolldown.Plugin {
  return {
    name: 'xaendar:dependency-scan',
    transform: {
      filter: { id: COMPONENT_TS_FILE_RE },
      async handler(code, id) {
        const lines = new Set<string>();
        // On Windows the search names the files with backslashes
        const folder = dirname(toPosixPath(id));
        try {
          const components = await extractComponentsMetadataFromSourceFile(createSourceFile(id, code, ScriptTarget.Latest, true), state.compilerOptions);
          for (const { templateUrl } of components?.values() ?? []) {
            if (templateUrl) {
              addTemplateImports(resolvePosixPath(folder, templateUrl), folder, state, lines);
            }
          }
        } catch {
          // An error of the component or of its template is reported once a page asks for them
          return null;
        }

        return lines.size ? { code: `${code}\n${[...lines].join('\n')}\n`, map: null } : null;
      }
    }
  };
}

/**
 * Adds the imports of the module of a template (see `loadTemplateModule`), the ones `@import lazy` leaves to a block
 * included, which an interaction loads.
 *
 * @param templatePath - The path of the template.
 * @param folder - The folder of the component, which the paths of the files are written from: Vite follows no absolute one.
 * @param state - The shared plugin state.
 * @param lines - The import declarations.
 * @throws If the template cannot be parsed, or the manifest of a library it imports cannot be read.
 */
function addTemplateImports(templatePath: string, folder: string, { host, compilerOptions, extensions }: Pick<XaendarPluginState, 'host' | 'compilerOptions' | 'extensions'>, lines: Set<string>): void {
  const source = host.readFile(templatePath);
  if (source === undefined) {
    return;
  }

  const nodes = parseTemplate(source, extensions?.registry);
  const templateDir = dirname(templatePath);
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const resolved = node.type === ASTNodeType.Import && resolveModule(templateDir, node.path, compilerOptions);
    if (!resolved) {
      continue;
    }

    const { fileName, external } = resolved;
    for (let j = 0; j < node.specifiers.length; j++) {
      // The class of a compiled library is imported from the path of its module, any other export of a package as written
      const module = external ? readLibraryMetadata(fileName, node.specifiers[j].imported)?.importPath ?? node.path : `./${posix.relative(folder, fileName)}`;
      lines.add(`import ${JSON.stringify(module)};`);
    }
  }

  if (extensions) {
    // Without the names, which nothing uses: an import of TypeScript whose names are unused is dropped
    for (const { module } of getRuntimeImports(nodes, extensions.registry, 'client')) {
      lines.add(`import ${JSON.stringify(module)};`);
    }
  }
}
