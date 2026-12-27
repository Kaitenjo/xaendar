import { type ComponentOrDirectiveMetadata, resolveShimPosition, type Span, type SymbolImport, walkTemplate } from '@xaendar/compiler';
import { dirname } from 'node:path';
import { type CompilerOptions, isIdentifier, isVariableStatement } from 'typescript';
import type { DefinitionTarget } from '../types/definition-target.type';
import type { ExtensionErrorReporter } from '../types/extension-error-reporter.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { TemplateDefinition } from '../types/template-definition.type';
import { withoutCallSignature } from '../utils/call-signature/call-signature.utils';
import { askDirectives, askExtensionElements, askExtensions } from '../utils/extension-editor/extension-editor.utils';
import { resolveModulePath } from '../utils/module-path/module-path.utils';
import { normalizeFileName } from '../utils/path/path.utils';
import { findInnermostSpan, toTemplateSpan } from '../utils/template-span/template-span.utils';

/**
 * Finds the definitions of the symbol at an offset of a template:
 * - the name of a symbol imported by `@import`, the tag name of a component, the selector of a directive: the class;
 * - the name of a scope before a tag (`legacy` of `<legacy:acme-button>`): the variable its module exports it with;
 * - the path of an `@import`: the imported file;
 * - an attribute or an event bound to a component or directive: its `@Property` or `@Event` accessor, inherited ones included;
 * - an identifier of an expression or the handler of an event: what TypeScript finds in the shim, the variables
 *   declared by the template (e.g. the item of a `@for`) being reported in the template itself. A signal read by calling
 *   it leads to its declaration alone, not to the call signature of its type too.
 *
 * Where these find none, the extensions of the compiler are asked: about the argument of a directive they know (see
 * `ExtensionDirectiveEditor.definition`), then the innermost node of one holding the offset (see `ExtensionEditor.definition`), then the innermost element holding data of one (see `ExtensionEditorElement.definition`).
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The definitions found, none if the offset is not on a symbol.
 */
export function getTemplateDefinition(analysis: TemplateAnalysis, offset: number, report?: ExtensionErrorReporter): TemplateDefinition[] {
  const target = findDefinitionTarget(analysis, offset);
  const definitions = target ? [...target.definitions] : getTypeScriptDefinitions(analysis, offset);
  if (definitions.length) {
    return definitions;
  }

  const found = askDirectives(analysis, offset, 'directives.editor.definition', (editor, argument, context) => {
    const extensionDefinitions = editor.definition?.(argument, context);
    return extensionDefinitions?.length ? extensionDefinitions : undefined;
  }, report) ?? askExtensions(analysis, offset, 'editor.definition', (editor, node, context) => {
    const extensionDefinitions = editor.definition?.(node, context);
    return extensionDefinitions?.length ? extensionDefinitions : undefined;
  }, report) ?? askExtensionElements(analysis, offset, 'editor.element.definition', (editor, element, context) => {
    const extensionDefinitions = editor.element?.definition?.(element, context);
    return extensionDefinitions?.length ? extensionDefinitions : undefined;
  }, report);
  return found ? [...found] : [];
}

/**
 * Finds the part of a template, among those whose definition is known from the metadata of the components and
 * directives it imports (see {@link getTemplateDefinition}), at an offset.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The innermost part containing the offset, `undefined` if the offset is not on one.
 */
export function findDefinitionTarget(analysis: TemplateAnalysis, offset: number): DefinitionTarget | undefined {
  return findInnermostSpan(collectTargets(analysis), offset);
}

/**
 * Collects the parts of a template whose definition is known from the metadata of the components and directives it imports.
 *
 * @param analysis - The analysis of the template.
 * @returns The parts, with their definitions.
 */
function collectTargets({ ast, metadatas, imports, symbols, templatePath, languageService, registry }: TemplateAnalysis): DefinitionTarget[] {
  const targets = new Array<DefinitionTarget>();
  for (let i = 0; i < imports.length; i++) {
    const { specifier, metadata } = imports[i];
    addTarget(targets, specifier.importedSpan, getClassDefinition(metadata));
    addTarget(targets, specifier.localSpan, getClassDefinition(metadata));
  }

  walkTemplate(ast, metadatas, {
    importNode: node => addTarget(targets, node.pathSpan, getModuleDefinition(dirname(templatePath), node.path, languageService.getProgram()!.getCompilerOptions())),
    element: (node, component) => {
      // The name of the scope before the tag leads to the scope its module exports
      if (node.scopeSpan) {
        addTarget(targets, node.scopeSpan, getScopeDefinition(symbols.find(({ scope }) => scope?.name === node.scope), languageService));
      }

      addTarget(targets, node.nameSpan, component && getClassDefinition(component));
      addTarget(targets, node.closeNameSpan, component && getClassDefinition(component));
    },
    directive: (node, directive) => addTarget(targets, node.selectorSpan, directive && getClassDefinition(directive)),
    attribute: (node, owner) => addTarget(targets, node.nameSpan, owner?.properties.get(node.name)?.declaration),
    // The listener of a two-way binding shares the name of its input, which leads to the same accessor
    event: (node, owner) => !node.twoWay && addTarget(targets, node.nameSpan, owner?.events.get(node.name)?.declaration)
  }, false, registry);

  return targets;
}

/**
 * Returns where the class of a component or directive is defined.
 *
 * @param metadata - The metadata of the component or directive.
 * @returns The span of the name of the class in its file, `undefined` for one of a compiled library, read from its
 *   manifest: TypeScript finds it in the declarations of the package.
 */
function getClassDefinition(metadata: ComponentOrDirectiveMetadata): TemplateDefinition | undefined {
  if ('library' in metadata) {
    return undefined;
  }

  const { klass } = metadata.typescriptNodes;
  const sourceFile = klass.getSourceFile();
  return { fileName: sourceFile.fileName, span: { start: klass.name.getStart(sourceFile), end: klass.name.getEnd() } };
}

/**
 * Returns where a scope a template imports is declared: the name of the variable its module exports it with.
 *
 * @param symbol - The import of the scope, `undefined` when the template imports no scope with the name.
 * @param languageService - The language service of the project, whose program holds the module.
 * @returns The span of the name in its module, the start of the module when the name is not found there, `undefined`
 *   without import.
 */
function getScopeDefinition(symbol: SymbolImport | undefined, languageService: TemplateAnalysis['languageService']): TemplateDefinition | undefined {
  if (!symbol) {
    return undefined;
  }

  const { modulePath, imported } = symbol;
  const sourceFile = languageService.getProgram()!.getSourceFile(modulePath);
  const statements = sourceFile?.statements;
  if (statements) {
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      const declaration = isVariableStatement(statement) ? statement.declarationList.declarations.find(({ name }) => isIdentifier(name) && name.text === imported) : undefined;
      if (declaration) {
        return { fileName: modulePath, span: { start: declaration.name.getStart(sourceFile), end: declaration.name.getEnd() } };
      }
    }
  }

  return { fileName: modulePath, span: { start: 0, end: 0 } };
}

/**
 * Returns the file imported by an `@import` statement.
 *
 * @param templateDir - The directory of the template.
 * @param path - The path of the `@import`.
 * @param options - The options of the project, which drive how the paths that are not relative are resolved.
 * @returns The start of the imported file, `undefined` if it cannot be resolved.
 */
function getModuleDefinition(templateDir: string, path: string, options: CompilerOptions): TemplateDefinition | undefined {
  const fileName = resolveModulePath(templateDir, path, options);
  return fileName ? { fileName, span: { start: 0, end: 0 } } : undefined;
}

/**
 * Asks TypeScript the definitions of the identifier of the shim the offset of the template is mapped onto.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The definitions, those inside the shim converted into spans of the template.
 */
function getTypeScriptDefinitions({ typeCheck, languageService, shimPath, bodyLineOffset, templatePath }: TemplateAnalysis, offset: number): TemplateDefinition[] {
  const shimPosition = resolveShimPosition(typeCheck.mappingTable, offset);
  const shimFile = languageService.getProgram()?.getSourceFile(shimPath);
  if (!shimPosition || !shimFile) {
    return [];
  }

  const position = shimFile.getPositionOfLineAndCharacter(shimPosition.line + bodyLineOffset, shimPosition.character);
  const shimKey = normalizeFileName(shimPath);
  const definitions = new Array<TemplateDefinition>();

  const answered = languageService.getDefinitionAtPosition(shimPath, position);
  if (answered?.length) {
    const shimDefinitions = withoutCallSignature(answered);
    for (let i = 0; i < shimDefinitions.length; i++) {
      const { fileName, textSpan } = shimDefinitions[i];
      if (normalizeFileName(fileName) !== shimKey) {
        definitions.push({ fileName, span: { start: textSpan.start, end: textSpan.start + textSpan.length } });
      } else {
        // A variable declared by the template, e.g. the item of a `@for`: its declaration is mapped onto the template
        const span = toTemplateSpan(typeCheck, shimFile, bodyLineOffset, textSpan.start, textSpan.length);
        if (span) {
          definitions.push({ fileName: templatePath, span });
        }
      }
    }
  }

  return definitions;
}

/**
 * Adds a part of a template to the ones whose definition is known, when it is written and its definition is known.
 *
 * @param targets - The parts, filled.
 * @param span - The span of the part, `undefined` when it is not written.
 * @param declaration - The definition of the part, `undefined` when it is not known.
 */
function addTarget(targets: DefinitionTarget[], span: Span | undefined, declaration: TemplateDefinition | undefined): void {
  if (span && declaration) {
    targets.push({ span, definitions: [{ ...declaration, origin: span }] });
  }
}
