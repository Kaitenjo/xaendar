import type { ExtensionDirectiveArgument, ExtensionDirectiveCheckContext, ExtensionProject } from '@xaendar/compiler/extension';
import { COMPUTED_PART } from '../constants/computed-part.constant';
import { TARGET_ARGUMENT } from '../constants/target-argument.constant';
import type { Expression, Node, TemplateLiteralType, Type } from '../types/typescript.type';
import { findClosestPattern } from '../utils/closest-pattern/closest-pattern.utils';
import { readRouteTable } from '../utils/route-table/route-table.utils';
import { readTargets } from '../utils/target/target.utils';

/**
 * Writes the type error of a target matching no route as a sentence, with the route it was likely meant for:
 * `No route matches "/usres/42". Did you mean "/users/:id"?`. The type of the argument (`RouteTarget`) alone decides which
 * targets are refused: it turns each of them into a type naming it, which is read here.
 *
 * @param argument - The argument.
 * @param context - Where it is written, the project, and what reports a problem.
 */
export function checkTarget(argument: ExtensionDirectiveArgument, context: ExtensionDirectiveCheckContext): void {
  const value = argument.name === TARGET_ARGUMENT ? context.getValueNode() : undefined;
  const refused = value && findRefusedTargets(value, context.project);
  if (!refused?.length) {
    return;
  }

  const { project, source } = context;
  const table = readRouteTable(project);
  const targets = readTargets(argument, source, project.typescript);
  for (const { text, written } of refused) {
    const closest = table && findClosestPattern(text, table);
    context.report({
      message: `No route matches "${written}".${closest ? ` Did you mean "${closest}"?` : ''}`,
      severity: 'error',
      // The string writing it, when the expression chooses between several: the whole value when the code computes the target
      span: targets.find(target => target.text === text)?.span,
      replacesTypeErrors: true
    });
  }
}

/**
 * A target its type refuses.
 */
type RefusedTarget = {
  /**
   * Its text, `COMPUTED_PART` for each part computed by the code, as the one of a `Target`.
   */
  readonly text: string;
  /**
   * The same, the computed parts written with their type (`/users/${number}`).
   */
  readonly written: string;
};

/**
 * Lists the targets a value may be that its type refuses.
 *
 * @param value - The value of the argument, in the code the template is type-checked with.
 * @param project - The project.
 * @returns The targets, once each.
 */
function findRefusedTargets(value: Expression, { checker, typescript }: ExtensionProject): RefusedTarget[] {
  // The value is checked as `value satisfies RouteTarget<…>`, in parentheses when it is an expression
  let check: Node = value.parent;
  while (!typescript.isSatisfiesExpression(check)) {
    check = check.parent;
  }

  const read = (type: Type): RefusedTarget | undefined => {
    if (type.isStringLiteral()) {
      return { text: type.value, written: type.value };
    }

    if (!(type.flags & typescript.TypeFlags.TemplateLiteral)) {
      return undefined;
    }

    const { texts, types } = type as TemplateLiteralType;
    return { text: texts.join(COMPUTED_PART), written: texts.map((text, index) => index ? `\${${checker.typeToString(types[index - 1])}}${text}` : text).join('') };
  };

  const list = (type: Type): RefusedTarget[] => (type.isUnion() ? type.types : [type]).map(read).filter(target => target !== undefined);
  const expected = new Set(list(checker.getTypeFromTypeNode(check.type)).map(({ written }) => written));
  return list(checker.getTypeAtLocation(value)).filter(({ written }) => expected.has(`No route matches "${written}"`));
}
