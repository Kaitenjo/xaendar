import type { ExtensionDirectiveArgument, ExtensionDirectivePositionContext, ExtensionHover } from '@xaendar/compiler/extension';
import { toCodeSpan } from '@xaendar/internals';
import { findShownClass } from '../utils/route-table/route-table.utils';
import { findTargetAt } from '../utils/target-match/target-match.utils';
import { writeTarget } from '../utils/target/target.utils';

/**
 * What the editor shows on a target: the route it leads to, the value of each of its parameters, and the element it shows or
 * the path it redirects to.
 *
 * @param argument - The argument the cursor rests on.
 * @param context - Where it is, and the project.
 * @returns The hover, `undefined` when the cursor is on no target, or the route is not known.
 */
export function hoverTarget(argument: ExtensionDirectiveArgument, context: ExtensionDirectivePositionContext): ExtensionHover | undefined {
  const found = findTargetAt(argument, context);
  if (!found) {
    return undefined;
  }

  const { target, match: { route, segments } } = found;
  const lines = [`**Route** ${toCodeSpan(route.pattern)}`];
  const parameters = segments.filter(({ name }) => name === '**' || name.startsWith(':'));
  if (parameters.length) {
    lines.push(parameters.map(({ name, start, end }) => `- ${toCodeSpan(name === '**' ? name : name.slice(1))}: ${toCodeSpan(writeTarget(target, start, end))}`).join('\n'));
  }

  const shown = findShownClass(route, context.project);
  if (route.redirectTo !== undefined) {
    lines.push(`Redirects to ${toCodeSpan(route.redirectTo)}`);
  } else if (route.redirects) {
    lines.push('Redirects to a computed path');
  } else if (shown) {
    lines.push(`Shows ${toCodeSpan(shown)}`);
  }

  return { contents: lines.join('\n\n'), span: target.span };
}
