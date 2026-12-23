import type { ExtensionDefinition, ExtensionDirectiveArgument, ExtensionDirectivePositionContext } from '@xaendar/compiler/extension';
import { findTargetAt } from '../utils/target-match/target-match.utils';

/**
 * Where the editor leads from a target: the `path` of the route it leads to, in the table.
 *
 * @param argument - The argument the cursor rests on.
 * @param context - Where it is, and the project.
 * @returns The path, `undefined` when the cursor is on no target, or the types do not tell where the route is written.
 */
export function defineTarget(argument: ExtensionDirectiveArgument, context: ExtensionDirectivePositionContext): readonly ExtensionDefinition[] | undefined {
  const found = findTargetAt(argument, context);
  const declaration = found?.match.route.declaration;
  return declaration && [{ ...declaration, origin: found!.target.span }];
}
