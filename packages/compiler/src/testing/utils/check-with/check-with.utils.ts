import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as typescript from 'typescript';
import { parseTemplate, resolveTemplateImports, typeCheckTemplateTolerant } from '../../../compile/compile';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { checkDirectiveArguments, replacesTypeError } from '../../../extension/utils/directive-checks/directive-checks.utils';
import { createExtensionProject } from '../../../extension/utils/extension-project/extension-project.utils';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { TypeCheckResult } from '../../../type-checker/types/type-checker-result.type';
import type { TypeCheckTolerantResult } from '../../../type-checker/types/type-checker-tolerant-result.type';
import { resolveTemplateSpan, toTemplateMessage } from '../../../type-checker/utils/mapping-resolver/mapping-resolver.utils';
import type { ClassDeclarationWithName } from '../../../types/typescript-decorator-nodes/class-declaration-with-name.type';
import type { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';
import type { ImportedSymbol } from '../../../types/imported-symbol.type';
import type { Span } from '../../../types/span.type';
import { extractComponentMembers } from '../../../utils/extract-component-members/extract-component-members.utils';
import { readLibraryMetadata } from '../../../utils/package-libraries/package-libraries.utils';
import { extractComponentsMetadataFromSourceFile, extractDirectivesMetadataFromSourceFile } from '../../../utils/metadata/metadata.utils';
import { resolveExportedClass, resolveModulePath } from '../../../utils/resolve-declaration/resolve-declaration.utils';
import { readScopeExport } from '../../../utils/scope-export/scope-export.utils';
import { CORE_STUB } from '../../constants/core-stub.constant';
import type { CheckWithDiagnostic } from '../../types/check-with-diagnostic.type';
import type { CheckWithOptions } from '../../types/check-with-options.type';
import type { CheckWithResult } from '../../types/check-with-result.type';
import { toDiagnostic } from '../compile-with/compile-with.utils';

/**
 * The line of the type-check file the code of the template starts at, after the import of the component and its instance.
 */
const BODY_LINE_OFFSET = 2;

/**
 * Type-checks a template with some extensions in a project of a few files, to specify what they know of the directives of
 * their package (`CompilerExtension.directives`): TypeScript checks the arguments, as in a build, then the extensions, whose
 * problems may replace the type errors. The project lives in a temporary folder, deleted before the function returns: its
 * program stays, for the functions of an editor called with the arguments and the context returned.
 *
 * @example
 * const { diagnostics } = await checkWith([linksExtension], `
 *   @import { LinkDirective } from '@acme/links';
 *   <a @@link(to="/nowhere")></a>
 * `, { files: {
 *   'node_modules/@acme/links/package.json': '{ "name": "@acme/links", "types": "./index.ts" }',
 *   'node_modules/@acme/links/index.ts': LINKS,
 *   'routes.ts': 'export const routes = [{ path: \'/users\' }];'
 * } });
 *
 * @param extensions - The extensions.
 * @param template - The source of the template.
 * @param options - The files of the project, the members of the component and the options of TypeScript.
 * @returns The problems, the arguments of the directives the extensions know and the project.
 * @throws When the extensions are not valid, the template cannot be parsed or imports a module that does not exist, and what a
 *   check throws, which fails a build.
 */
export async function checkWith(extensions: readonly CompilerExtension[], template: string, options: CheckWithOptions = {}): Promise<CheckWithResult> {
  const registry = createRegistry(extensions);
  const { files = {}, members = '', compilerOptions = {} } = options;
  // The real path, which TypeScript resolves the files of the packages to, with the slashes it writes
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-check-with-'))).replaceAll('\\', '/');
  try {
    const write = (path: string, text: string): string => {
      const file = join(root, path).replaceAll('\\', '/');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      return file;
    };

    const sources = Object.entries(files).map(([path, text]) => write(path, text)).filter(path => /\.tsx?$/.test(path) && !path.includes('/node_modules/'));
    const component = write('component.ts', `export class Component {\n${members}\n}\n`);
    const tsOptions: typescript.CompilerOptions = {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      target: typescript.ScriptTarget.ESNext,
      module: typescript.ModuleKind.ESNext,
      moduleResolution: typescript.ModuleResolutionKind.Bundler,
      types: [],
      ...compilerOptions,
      paths: { '@xaendar/core': [write('core-stub.ts', CORE_STUB)], ...compilerOptions.paths }
    };

    const { errors, ...result } = await typeCheck(template, component, tsOptions, registry);
    const shim = write('component.typecheck.ts', `import { Component } from './component';\ndeclare const root: Component;\n${result.text}`);
    const program = typescript.createProgram([shim, ...sources], tsOptions);
    const context = { templatePath: `${root}/component.html`, source: template, registry, project: createExtensionProject(typescript, () => program) };
    const checks = checkDirectiveArguments(result, { path: shim, bodyLineOffset: BODY_LINE_OFFSET }, context, error => {
      throw error;
    });

    return {
      diagnostics: [
        ...errors.map((error): CheckWithDiagnostic => ({ ...toDiagnostic(error), severity: 'error' })),
        ...program.getSemanticDiagnostics(program.getSourceFile(shim)).map((diagnostic): CheckWithDiagnostic => ({
          message: toTemplateMessage(typescript.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
          span: toTemplateSpan(diagnostic, result.mappingTable),
          severity: 'error'
        })).filter(({ span }) => !replacesTypeError(checks, span)),
        ...(checks ?? []).map(({ extension, message, span, severity }): CheckWithDiagnostic => ({ extension, message, span, severity }))
      ],
      directiveArguments: result.directiveArguments ?? [],
      context
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/**
 * Type-checks a template, the modules it imports read from the project.
 *
 * @param template - The source of the template.
 * @param component - The path of the module of the component, in the folder of the template.
 * @param options - The options of TypeScript.
 * @param registry - The extensions.
 * @returns The type-check code, with the errors of the nodes failing.
 */
async function typeCheck(template: string, component: string, options: typescript.CompilerOptions, registry: ExtensionRegistry): Promise<TypeCheckTolerantResult> {
  const nodes = parseTemplate(template, registry);
  const { metadatas, symbols } = await resolveTemplateImports(nodes.filter(node => node.type === ASTNodeType.Import), dirname(component), {
    getImport: (imported, _local, baseDir, path) => getImport(imported, baseDir, path, options)
  });
  // As the build and the editor read them: a member hides a global of the same name (`name`, `status`)
  const file = typescript.createSourceFile(component, readFileSync(component, 'utf-8'), typescript.ScriptTarget.ESNext, true);
  const { shadowingMembers, reactiveMembers } = extractComponentMembers(file, file.statements[0] as ClassDeclarationWithName, options, registry);
  return await typeCheckTemplateTolerant(template, nodes, metadatas, shadowingMembers, [], symbols, reactiveMembers, undefined, true, true, registry);
}

/**
 * Resolves what a template imports: a component or a directive, a scope, or another symbol.
 *
 * @param imported - The name the module exports it with, `*` for a namespace.
 * @param baseDir - The folder of the file importing it.
 * @param path - The path of the module, as the file writes it.
 * @param options - The options of TypeScript.
 * @returns The metadata, or the symbol.
 * @throws When the module does not exist.
 */
async function getImport(imported: string, baseDir: string, path: string, options: typescript.CompilerOptions): Promise<ComponentOrDirectiveMetadata | ImportedSymbol> {
  const modulePath = resolveModulePath(path, `${baseDir}/component.html`, options);
  if (!modulePath) {
    throw new Error(`Cannot find module "${path}"`);
  }

  // Taken as able to read a signal, as the ones the compiler cannot read
  const symbol: ImportedSymbol = { type: 'symbol', modulePath, reactive: true };
  if (imported === '*') {
    return symbol;
  }

  const library = readLibraryMetadata(modulePath, imported);
  if (library) {
    return library;
  }

  const exported = resolveExportedClass(modulePath, imported, options);
  if (exported?.declaration.name) {
    const { sourceFile, declaration: { name: { text } } } = exported;
    const metadata = (await extractDirectivesMetadataFromSourceFile(sourceFile, options))?.get(text) ?? (await extractComponentsMetadataFromSourceFile(sourceFile, options))?.get(text);
    if (metadata) {
      return metadata;
    }
  }

  return { ...symbol, scope: readScopeExport(modulePath, imported, options) };
}

/**
 * Finds where in the template a type error is.
 *
 * @param diagnostic - The error, in the file holding the type-check code.
 * @param mappingTable - The mapping table of the code.
 * @returns The span, `undefined` when it is on no part of the template.
 */
function toTemplateSpan({ file, start, length }: typescript.Diagnostic, mappingTable: TypeCheckResult['mappingTable']): Span | undefined {
  // ! are safe assertions: the semantic diagnostics of a file point to it
  const { line, character } = file!.getLineAndCharacterOfPosition(start!);
  return resolveTemplateSpan(mappingTable, { line: line - BODY_LINE_OFFSET, character }, length);
}
