import type { ExtensionDirectiveArgument, ExtensionDirectivePositionContext } from '@xaendar/compiler/extension';
import { encodePath, matchRoutes } from '../../../utils/match/match.utils';
import type { RouteTable } from '../../types/route-table.type';
import type { MatchedSegment, TargetMatch } from '../../types/target-match.type';
import type { Target } from '../../types/target.type';
import { readRouteTable } from '../route-table/route-table.utils';
import { isRelativeTarget, readTargets } from '../target/target.utils';

/**
 * Finds the route a target leads to, with the matcher of the router: the first of the table, a computed part taken as one
 * segment, or as a part of one, which only a parameter takes, as the types do.
 *
 * @param text - The text of the target.
 * @param table - The table of the application.
 * @returns The route, `undefined` for a target relative to the page shown, one matching no route, or one a route whose path is
 *   computed may take.
 */
export function matchTarget(text: string, { records, infos }: RouteTable): TargetMatch | undefined {
  if (isRelativeTarget(text)) {
    return undefined;
  }

  // ! are safe assertions: a string always has a first part, and the records are the ones of the infos
  const path = text.split(/[?#]/, 1)[0]!;
  const matched = matchRoutes(records, encodePath(path)).records.at(-1);
  const route = matched && infos.get(matched.route)!;
  if (!route || route.computed) {
    return undefined;
  }

  const written = [...path.matchAll(/[^/]+/g)].map(({ 0: segment, index }) => ({ start: index, end: index + segment.length }));
  const segments = new Array<MatchedSegment>();
  for (let i = 0; i < route.segments.length; i++) {
    const name = route.segments[i];
    if (name === '**') {
      const start = written[i]?.start ?? path.length;
      segments.push({ name, start, end: Math.max(start, written.at(-1)?.end ?? start) });
      break;
    }

    segments.push({ name, ...written[i] });
  }

  return { route, segments };
}

/**
 * Finds the target the cursor rests on, and the route it leads to.
 *
 * @param argument - The argument the cursor rests on.
 * @param context - Where it is, and the project.
 * @returns The target and its route, `undefined` when there is none (see {@link matchTarget}).
 */
export function findTargetAt(argument: ExtensionDirectiveArgument, { source, offset, project }: ExtensionDirectivePositionContext): { target: Target, match: TargetMatch } | undefined {
  const target = readTargets(argument, source, project.typescript).find(({ span }) => span.start <= offset && offset <= span.end);
  const table = target && readRouteTable(project);
  const match = table && matchTarget(target.text, table);
  return match && { target, match };
}
