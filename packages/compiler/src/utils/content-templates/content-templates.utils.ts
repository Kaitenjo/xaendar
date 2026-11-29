import type { GeneratorContext } from '../../generator/context/context';
import { getTemplateKey } from '../../generator/utils/scope-generation/scope-generation.utils';
import { toStringLiteral } from '../../generator/utils/generator/generator.utils';
import { toObjectLiteral } from '../../generator/utils/module-code/module-code.utils';
import { ASTNodeType } from '../../parser/types/node.enum';
import type { AttributeNode } from '../../parser/types/nodes/attribute-node.type';
import type { ElementNode } from '../../parser/types/nodes/element-node.type';
import { isStructuralElement } from '../../parser/utils/scope-declarations/scope-declarations.utils';

/**
 * Describes the templates passed as content to a component: the `<template name(…)>` written among the children of
 * its element, each one by its name, the template, as the scope rendering the element declares it (the constant of the
 * module describing it in the browser, the function writing it on the server), and its static attributes, a frozen
 * constant of the module. The runtime passes them to the component before connecting it (`_setContentTemplates`),
 * which reads them with `@Query.contentTemplate` and `@Query.contentTemplateAll`. The scope rendering the element
 * declares them, since an element opens no scope: several of them may have the same name, so each one is read by the
 * name of its own function, never by its name.
 *
 * @example
 * // <my-list><template row(item: Item)>…</template><template column(item: Item) header="Total">…</template></my-list>
 * mapContentTemplates(node, context);
 * // ["{ name: 'row', template: template_row_9$template }",
 * //  "{ name: 'column', template: template_column_50$template, attributes: template_column_50$attributes }"]
 *
 * @param element - The element of the component.
 * @param context - The context of the scope rendering the element.
 * @param server - Whether the code renders on the server, where a template is the function writing it.
 * @returns The code of the descriptors, one per template, in the order they are written.
 * @throws If a structural directive is applied to the element: its content is a scope of its own, created with it.
 */
export function mapContentTemplates(element: ElementNode, context: GeneratorContext, server = false): string[] {
  const descriptors = new Array<string>();
  const { children } = element;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === ASTNodeType.Template) {
      const { name } = child.declaration;
      if (isStructuralElement(element)) {
        throw new Error(`<${element.tagName}> cannot receive the template "${name}" as content: a structural directive is applied to it, whose content is a scope of its own. Apply the directive to an element wrapping it`, { cause: child.declaration.nameSpan });
      }

      const key = getTemplateKey(child);
      const members = [`name: ${toStringLiteral(name)}`, `template: ${server ? key : `${key}$template`}`];
      if (child.attributes) {
        members.push(`attributes: ${context.declareConstant(`${key}$attributes`, `Object.freeze(${toAttributesLiteral(child.attributes)})`)}`);
      }

      descriptors.push(toObjectLiteral(members));
    }
  }

  return descriptors;
}

/**
 * Writes the static attributes of a template as an object literal, by name: an attribute written without value holds
 * `''`, as in HTML.
 *
 * @param attributes - The attributes.
 * @returns The object literal.
 */
function toAttributesLiteral(attributes: readonly AttributeNode[]): string {
  return toObjectLiteral(attributes.map(({ name, value, bare }) => `${toStringLiteral(name)}: ${toStringLiteral(bare ? '' : value as string)}`));
}
