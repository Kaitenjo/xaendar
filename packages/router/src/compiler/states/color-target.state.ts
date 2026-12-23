import type { ExtensionDirectiveArgument, ExtensionDirectiveEditorContext, ExtensionSemanticToken } from '@xaendar/compiler/extension';
import { readRouteTable } from '../utils/route-table/route-table.utils';
import { matchTarget } from '../utils/target-match/target-match.utils';
import { readTargets } from '../utils/target/target.utils';

/**
 * What the editor colors in a target leading to a route: its static segments as properties, the values of the parameters as
 * variables. The parts the code computes keep the colors of the code.
 *
 * @param argument - The argument.
 * @param context - The template and the project.
 * @returns The segments.
 */
export function colorTarget(argument: ExtensionDirectiveArgument, { source, project }: ExtensionDirectiveEditorContext): ExtensionSemanticToken[] {
  const targets = readTargets(argument, source, project.typescript);
  const table = targets.length ? readRouteTable(project) : undefined;
  const tokens = new Array<ExtensionSemanticToken>();
  if (!table) {
    return tokens;
  }

  for (const target of targets) {
    const { offsets, text } = target;
    for (const { name, start, end } of matchTarget(text, table)?.segments ?? []) {
      const type = name === '**' || name.startsWith(':') ? 'variable' : 'property';
      // One token for each run of characters of the template: a computed part and a slash end it
      let first = start;
      for (let i = start; i <= end; i++) {
        if (i === end || offsets[i] === -1 || text[i] === '/') {
          if (i > first) {
            tokens.push({ span: { start: offsets[first], end: offsets[i - 1] + 1 }, type });
          }

          first = i + 1;
        }
      }
    }
  }

  return tokens;
}
