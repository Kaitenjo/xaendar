import { type ComponentContentTemplateMetadata, type ComponentMetadata, type ExtensionRegistry, resolveShimPosition, type Span, walkTemplate } from '@xaendar/compiler';
import { toCodeBlock, toCodeSpan } from '@xaendar/internals';
import { displayPartsToString, forEachChild, isIdentifier, isPropertyDeclaration, isTupleTypeNode, isTypeReferenceNode, type LanguageService, type Node, type QuickInfo, type TypeNode } from 'typescript';
import { findDefinitionTarget } from '../template-definition/template-definition';
import type { ExtensionErrorReporter } from '../types/extension-error-reporter.type';
import type { DefinitionTarget } from '../types/definition-target.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { TemplateHover } from '../types/template-hover.type';
import { withoutCallSignature } from '../utils/call-signature/call-signature.utils';
import { getComponentParts } from '../utils/component-parts/component-parts.utils';
import { askDirectives, askExtensionElements, askExtensions } from '../utils/extension-editor/extension-editor.utils';
import { toTemplateSpan } from '../utils/template-span/template-span.utils';

/**
 * Finds what to show on the part of a template at an offset:
 * - the tag name of a component, the selector of a directive: the signature and the JSDoc of its class, and the parts
 *   a component exposes and the templates it reads from its content;
 * - an attribute or an event bound to a component or directive: the ones of its `@Property` or `@Event` accessor;
 * - an identifier of an expression or the handler of an event: what TypeScript knows about it, a signal read by calling
 *   it with the JSDoc of its declaration.
 *
 * Where there is nothing of these to show, the extensions of the compiler are asked: about the argument of a directive they
 * know (see `ExtensionDirectiveEditor.hover`), then the innermost node of one holding the offset (see `ExtensionEditor.hover`), then the innermost element holding data of one (see
 * `ExtensionEditorElement.hover`).
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The hover, `undefined` if there is nothing to show at the offset.
 */
export function getTemplateHover(analysis: TemplateAnalysis, offset: number, report?: ExtensionErrorReporter): TemplateHover | undefined {
  const target = findDefinitionTarget(analysis, offset);
  const hover = target ? getDeclarationHover(analysis, target) : getTypeScriptHover(analysis, offset);
  return addComponentSections(analysis, offset, hover)
    ?? askDirectives(analysis, offset, 'directives.editor.hover', (editor, argument, context) => editor.hover?.(argument, context), report)
    ?? askExtensions(analysis, offset, 'editor.hover', (editor, node, context) => editor.hover?.(node, context), report)
    ?? askExtensionElements(analysis, offset, 'editor.element.hover', (editor, element, context) => editor.element?.hover?.(element, context), report);
}

/**
 * Adds to the hover of the tag name of a component the parts it exposes to `::part()` (see `getComponentParts`), when
 * they are known, telling the ones expressions write when they are open, and the templates it reads from its content.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param hover - The hover found, if any.
 * @returns The hover, with the sections of the component on its tag name.
 */
function addComponentSections({ ast, metadatas, languageService, registry }: TemplateAnalysis, offset: number, hover: TemplateHover | undefined): TemplateHover | undefined {
  let sections: string | undefined;
  let span: Span | undefined;
  walkTemplate(ast, metadatas, {
    element: (node, component) => {
      const name = [node.nameSpan, node.closeNameSpan].find(candidate => candidate && candidate.start <= offset && offset <= candidate.end);
      if (name && component) {
        sections = joinSections(describeParts(component, registry), describeContentTemplates(component, languageService));
        span = name;
      }
    }
  }, false, registry);

  if (!sections) {
    return hover;
  }

  return hover ? { ...hover, contents: `${hover.contents}\n\n${sections}` } : { contents: sections, span: span! };
}

/**
 * Joins the sections of the hover of a component, leaving out the missing ones.
 *
 * @param parts - The section of the parts, if any.
 * @param contentTemplates - The section of the content templates, if any.
 * @returns The sections, `undefined` when there is none.
 */
function joinSections(parts: string | undefined, contentTemplates: string | undefined): string | undefined {
  return parts && contentTemplates ? `${parts}\n\n${contentTemplates}` : parts ?? contentTemplates;
}

/**
 * Describes the parts a component exposes to `::part()`, when they are known.
 *
 * @param component - The component.
 * @param registry - The compiler extensions of the project, which its template may use.
 * @returns The section, `undefined` when the component exposes none or they are not known.
 */
function describeParts(component: ComponentMetadata, registry: ExtensionRegistry | undefined): string | undefined {
  const parts = getComponentParts(component, undefined, registry);
  if (!parts || (!parts.names.length && !parts.open)) {
    return undefined;
  }

  const names = parts.names.map(toCodeSpan).join(', ');
  return `**Parts**: ${names || 'none'}${parts.open ? `${names ? ', and' : ', but'} parts expressions write` : ''}`;
}

/**
 * Describes the templates a component reads from its content (`@Query.contentTemplate`): each one with the
 * parameters its accessor declares, when TypeScript can read them, and whether it is required or read any number of
 * times.
 *
 * @example
 * // **Content templates**: `row(user: User)`, `empty()` (required), `column(…)` (any number)
 *
 * @param component - The component.
 * @param languageService - The LanguageService of the project, which reads the source files of its accessors.
 * @returns The section, `undefined` when the component reads none.
 */
function describeContentTemplates({ contentTemplates }: ComponentMetadata, languageService: LanguageService): string | undefined {
  if (!contentTemplates?.size) {
    return undefined;
  }

  const descriptions = new Array<string>();
  for (const [name, template] of contentTemplates) {
    const kind = template.kind === 'required' ? ' (required)' : template.kind === 'all' ? ' (any number)' : '';
    descriptions.push(`${toCodeSpan(`${name}(${readDeclaredParameters(template, languageService) ?? '…'})`)}${kind}`);
  }

  return `**Content templates**: ${descriptions.join(', ')}`;
}

/**
 * Reads the parameters of a content template as the type of its accessor writes them, the elements of the tuple of its
 * `TemplateRef` or `ContentTemplate` (`QuerySignal<TemplateRef<[user: User]> | null>` gives `user: User`).
 *
 * @param template - The content template.
 * @param languageService - The LanguageService of the project.
 * @returns The parameters, `undefined` for a template of a compiled library or an accessor whose type writes no tuple.
 */
function readDeclaredParameters({ declaration }: ComponentContentTemplateMetadata, languageService: LanguageService): string | undefined {
  const sourceFile = declaration && languageService.getProgram()!.getSourceFile(declaration.fileName);
  const type = sourceFile && findAccessorType(sourceFile, declaration.span.start);
  const tuple = type && findTemplateTuple(type);
  return tuple?.elements.map(element => element.getText()).join(', ');
}

/**
 * Finds the type annotated on the accessor whose name starts at a position.
 *
 * @param node - The node to look into.
 * @param start - The position of the name of the accessor.
 * @returns The type, `undefined` if no accessor has its name there.
 */
function findAccessorType(node: Node, start: number): TypeNode | undefined {
  if (isPropertyDeclaration(node) && isIdentifier(node.name) && node.name.getStart() === start) {
    return node.type;
  }

  return node.pos <= start && start < node.end ? forEachChild(node, child => findAccessorType(child, start)) : undefined;
}

/**
 * Finds the tuple of the parameters of a template in the type of its accessor: the first type argument of a
 * `TemplateRef` or of a `ContentTemplate`, when it is a tuple.
 *
 * @param node - The node to look into.
 * @returns The tuple, `undefined` if the type has none.
 */
function findTemplateTuple(node: Node): ({ elements: readonly Node[] }) | undefined {
  if (isTypeReferenceNode(node) && isIdentifier(node.typeName) && (node.typeName.text === 'TemplateRef' || node.typeName.text === 'ContentTemplate')) {
    const params = node.typeArguments?.[0];
    return params && isTupleTypeNode(params) ? params : undefined;
  }

  return forEachChild(node, findTemplateTuple);
}

/**
 * Reads the hover of a part of a template from the declaration it leads to.
 *
 * @param analysis - The analysis of the template.
 * @param target - The part of the template.
 * @returns The hover, `undefined` if the part leads to a whole file (the path of an `@import`) or the declaration is unknown to TypeScript.
 */
function getDeclarationHover({ languageService }: TemplateAnalysis, { span, definitions }: DefinitionTarget): TemplateHover | undefined {
  const { fileName, span: declaration } = definitions[0];
  const contents = declaration.end > declaration.start ? toMarkdown(languageService.getQuickInfoAtPosition(fileName, declaration.start)) : undefined;
  return contents ? { contents, span } : undefined;
}

/**
 * Asks TypeScript what the identifier of the shim the offset of the template is mapped onto is.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The hover, `undefined` if the offset is not on a symbol.
 */
function getTypeScriptHover({ typeCheck, languageService, shimPath, bodyLineOffset }: TemplateAnalysis, offset: number): TemplateHover | undefined {
  const shimPosition = resolveShimPosition(typeCheck.mappingTable, offset);
  const shimFile = languageService.getProgram()?.getSourceFile(shimPath);
  if (!shimPosition || !shimFile) {
    return undefined;
  }

  const position = shimFile.getPositionOfLineAndCharacter(shimPosition.line + bodyLineOffset, shimPosition.character);
  const quickInfo = languageService.getQuickInfoAtPosition(shimPath, position);
  const contents = toMarkdown(quickInfo && withDeclarationDocumentation(quickInfo, languageService, shimPath, position));
  const span = quickInfo && toTemplateSpan(typeCheck, shimFile, bodyLineOffset, quickInfo.textSpan.start, quickInfo.textSpan.length);
  return contents && span ? { contents, span } : undefined;
}

/**
 * Documents a value called through its type, as every signal is read (`items()`), with the JSDoc of its declaration:
 * TypeScript answers the one of the call signature, which says the same of every signal.
 *
 * @param quickInfo - The quick info of a name.
 * @param languageService - The language service of the project.
 * @param shimPath - The path of the shim.
 * @param position - The position of the name in the shim.
 * @returns The quick info with the documentation and the tags of the declaration, as it is for a name that is not of a
 *   value called through its type or whose declaration has no JSDoc.
 */
function withDeclarationDocumentation(quickInfo: QuickInfo, languageService: LanguageService, shimPath: string, position: number): QuickInfo {
  const definitions = languageService.getDefinitionAtPosition(shimPath, position);
  if (!definitions?.length) {
    return quickInfo;
  }

  const declarations = withoutCallSignature(definitions);
  if (declarations.length === definitions.length) {
    return quickInfo;
  }

  const { fileName, textSpan } = declarations[0];
  const declared = languageService.getQuickInfoAtPosition(fileName, textSpan.start);
  return declared?.documentation?.length || declared?.tags?.length ? { ...quickInfo, documentation: declared.documentation, tags: declared.tags } : quickInfo;
}

/**
 * Writes what TypeScript knows about a symbol in markdown.
 *
 * @param quickInfo - The quick info of the symbol.
 * @returns The signature in a code block, then the documentation and the tags (`@param`, `@returns`…) of its JSDoc, `undefined` if there is no quick info.
 */
function toMarkdown(quickInfo: QuickInfo | undefined): string | undefined {
  if (!quickInfo) {
    return undefined;
  }

  const sections = [toCodeBlock(displayPartsToString(quickInfo.displayParts), 'ts')];
  const documentation = displayPartsToString(quickInfo.documentation);
  if (documentation) {
    sections.push(documentation);
  }

  const { tags } = quickInfo;
  if (tags?.length) {
    for (let i = 0; i < tags.length; i++) {
      const { name, text } = tags[i];
      const description = displayPartsToString(text);
      sections.push(description ? `*@${name}* — ${description}` : `*@${name}*`);
    }
  }

  return sections.join('\n\n');
}
