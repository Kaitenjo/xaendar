import type { ExtensionAttributeCompletion, ExtensionDirectiveCompletionContext } from '@xaendar/compiler/extension';
import { COMPUTED_PART } from '../constants/computed-part.constant';
import { TARGET_ARGUMENT } from '../constants/target-argument.constant';
import { findShownClass, listTargetRoutes, readRouteTable } from '../utils/route-table/route-table.utils';
import { matchTarget } from '../utils/target-match/target-match.utils';
import { isRelativeTarget } from '../utils/target/target.utils';

/**
 * What a value of the template cannot hold as it is, whichever quotes it is written between: a path with one of these is not
 * proposed, nor completed.
 */
const NOT_WRITTEN_PLAIN = /["'`{}<>&\\]/;

/**
 * Proposes the routes of the application for a target being written, as paths from its root: the parameters are placeholders,
 * the ones written already kept (`/users/42/` is completed with `/users/42/edit`). The redirects and the page not found are
 * left out.
 *
 * @param context - Where the target is being written, and the project.
 * @returns The paths, `undefined` for another argument, a target relative to the page shown, its query or its fragment.
 */
export function completeTarget({ argument, text, project }: ExtensionDirectiveCompletionContext): ExtensionAttributeCompletion[] | undefined {
  if (argument !== TARGET_ARGUMENT || (text && isRelativeTarget(text)) || /[?#]/.test(text) || NOT_WRITTEN_PLAIN.test(text)) {
    return undefined;
  }

  const table = readRouteTable(project);
  if (!table) {
    return undefined;
  }

  const written = text.split('/').filter(Boolean);
  // What is being written, when the text does not end at a slash: the segment it completes
  const partial = text.endsWith('/') ? undefined : written.pop();
  const completions = new Array<ExtensionAttributeCompletion>();
  for (const route of listTargetRoutes(table)) {
    const { segments } = route;
    if (NOT_WRITTEN_PLAIN.test(route.pattern) || !written.every((segment, index) => segments[index]?.startsWith(':') || segment === segments[index])) {
      continue;
    }

    const kept = [...written];
    if (partial !== undefined && segments[written.length]?.startsWith(':')) {
      kept.push(partial);
    }

    const rest = segments.slice(kept.length);
    // Nothing is left to write, but for the root of the application
    if (!rest.length && (text || segments.length)) {
      continue;
    }

    // A route before it may take what is written: `/users/` leads to `/users/:id`, never to `/:lang/guide`
    const match = matchTarget([...kept, ...rest.map(segment => isParameter(segment) ? COMPUTED_PART : segment)].join('/') || '/', table);
    if (match && match.route.pattern !== route.pattern) {
      continue;
    }

    const base = !text || text.startsWith('/') ? '/' : '';
    let placeholders = 0;
    completions.push({
      name: base + [...kept, ...rest].join('/'),
      detail: findShownClass(route, project),
      insert: rest.some(isParameter)
        ? base + [...kept.map(escapeSnippet), ...rest.map(segment => isParameter(segment) ? `\${${++placeholders}:${segment === '**' ? 'path' : escapeSnippet(segment.slice(1))}}` : escapeSnippet(segment))].join('/')
        : undefined
    });
  }

  return completions;
}

/**
 * Tells whether a segment of a route takes a value.
 *
 * @param segment - The segment.
 * @returns `true` for a parameter and a `**`.
 */
function isParameter(segment: string): boolean {
  return segment === '**' || segment.startsWith(':');
}

/**
 * Writes a text in a snippet, whose syntax reads `$`: the other characters it reads are in no path proposed.
 *
 * @param text - The text.
 * @returns The text, escaped.
 */
function escapeSnippet(text: string): string {
  return text.replaceAll('$', '\\$');
}
