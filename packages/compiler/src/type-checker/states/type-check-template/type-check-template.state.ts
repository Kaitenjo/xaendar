import type { TemplateNode } from '../../../parser/types/nodes/template-node.type';
import { getTemplateSpan } from '../../../parser/utils/expression-validator/expression-validator';
import { TypeCheckContext } from '../../models/context/context';
import type { LinePart } from '../../types/line-part.type';
import type { Line } from '../../types/line.type';
import type { ProcessNode } from '../../types/type-checker-process-node.type';
import { indentLines, line, mapped, plain } from '../../utils/line-builder/line-builder.utils';
import { mappedExpression } from '../../utils/mapped-expression/mapped-expression.utils';
import { typeCheckScope } from '../../utils/scope/scope.utils';
import { getContentFunction, getExpectedParametersType } from '../../utils/template-types/template-types.utils';

/**
 * Type-checks the content of a template in an arrow function, declared where the template is: its body is a scope of
 * its own, nested in the one declaring the template, whose names it reads, and its parameters are the ones of the
 * template, written as declared: the values the content reads. The declaration of the template reads the parameters of
 * the function (see `typeCheckScope`, declaring the template at the start of its scope), so that a parameter whose
 * argument may be left out is optional, and the type of a parameter typed by its default value is the one TypeScript
 * infers. A default value is checked as in JavaScript: it reads the names the content reads, and the parameters before
 * it. A parameter written without type takes the type of its argument, when the template is given as content to a
 * component rendering it with known arguments (see `declareContentTemplates`).
 *
 * @example
 * // <template row(item: Item, dense: boolean = false, count?: number)>…</template>
 * const __template12 = (item: Item, dense: boolean = false, count?: number): void => {
 *   …
 * };
 * // <user-list><template row(user)>…</template></user-list>
 * const __template30 = (user: __Expected30[0]): void => {
 *   …
 * };
 *
 * @param node - The `TemplateNode` to type-check.
 * @param processNode - Callback emitting the lines of each child node.
 * @param context - The enclosing type-check scope.
 * @returns The lines of the arrow function.
 * @throws If the template has static attributes without being passed as content to a component, or a parameter written
 *   without type is not given its type by a component.
 */
export function typeCheckTemplate(node: TemplateNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  if (node.attributes && !context.isContentTemplate(node.span.start)) {
    throw new Error(`The attributes of the template "${node.declaration.name}" describe it to a component it is given to as content, which reads them with @Query.contentTemplateAll: write the template among the children of the element of a component, or remove them`, { cause: node.attributes[0].span });
  }

  const templateContext = new TypeCheckContext(context);
  const { parameters } = node;
  for (let i = 0; i < parameters.length; i++) {
    templateContext.addUnresolvableIdentifier(parameters[i].name, 'variable');
  }

  const parts: LinePart[] = [`const ${getContentFunction(node)} = (`];
  for (let i = 0; i < parameters.length; i++) {
    if (i) {
      parts.push(', ');
    }

    typeCheckParameter(node, i, templateContext, parts);
  }

  parts.push('): void => {');
  const { declarations, lines } = typeCheckScope(node.children, templateContext, processNode);
  return [
    line(...parts),
    ...indentLines(declarations.concat(lines)),
    plain('};')
  ];
}

/**
 * Writes a parameter of the function a template is type-checked in, as declared: its name, `?` when it is optional,
 * its type, if any, and its default value, if any. A parameter written with neither type nor default value takes the
 * type of its argument from the parameters the component the template is given to expects of it.
 *
 * @param template - The template.
 * @param index - The index of the parameter.
 * @param context - The scope of the content of the template.
 * @param parts - The parts of the line the parameter is written to: its name and its type mapped onto the template, and
 *   its default value mapped as an expression.
 * @throws If the parameter has neither type nor default value, and no component gives it its type.
 */
function typeCheckParameter(template: TemplateNode, index: number, context: TypeCheckContext, parts: LinePart[]): void {
  const { name, nameSpan, type, typeSpan, optional, initializer } = template.parameters[index];
  parts.push(mapped(name, nameSpan));
  if (optional) {
    parts.push('?');
  }

  if (type && typeSpan) {
    parts.push(': ', mapped(type, typeSpan));
  } else if (!initializer) {
    if (!context.hasExpectedParameters(template.span.start)) {
      throw new Error(`The parameter '${name}' of template "${template.declaration.name}" needs a type or a default value, e.g. ${name}: string or ${name} = '': only a template given to a component reading it from its content (@Query.contentTemplate) takes the types of its arguments from it`, { cause: nameSpan });
    }

    parts.push(': ', mapped(`${getExpectedParametersType(template)}[${index}]`, nameSpan));
  }

  if (initializer) {
    parts.push(' = ', mappedExpression(initializer, context, getTemplateSpan(initializer)!));
  }
}
