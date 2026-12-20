import type { Route } from './route.type';

/**
 * The routes of the application, for the types of the router: an application registers its table by declaration
 * merging, and `navigate`, `href`, `isActive`, `prefetch`, `back` and `@@routerLink` then refuse a target matching no
 * route, at compile time. Nothing changes at runtime.
 *
 * @example
 * ```ts
 * export const routes = defineRoutes([…]);
 *
 * declare module '@xaendar/router' {
 *   interface Register {
 *     readonly routes: typeof routes;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- completed by the applications
export interface Register {}

/**
 * The table of {@link Register}, or any table when none is registered.
 */
export type RegisteredRoutes = Register extends { readonly routes: infer Routes extends readonly Route[] } ? Routes : readonly Route[];

/**
 * The segments of a path, the empty ones dropped as the router drops them (`/users//42/` is `users/42`).
 */
type Segments<Path extends string> = Path extends `${infer Head}/${infer Tail}`
  ? Head extends '' ? Segments<Tail> : [Head, ...Segments<Tail>]
  : Path extends '' ? [] : [Path];

/**
 * The segments a computed path (`string`) stands for: any rest of the path, as a `**` does, its nested routes included
 * (they are not read). Unlike `**`, it is never left out as a catch-all: the routes beside it stay checked.
 */
type ComputedRest = string & { readonly '~computedPath': true };

/**
 * The patterns taking every segment left: `**` and a computed path.
 */
type Rest = '**' | ComputedRest;

/**
 * The segments of every route of a table from the root, the routes holding nested routes and the redirects included:
 * a route with nested routes matches its own path.
 */
type PatternsOf<Routes, Prefix extends readonly string[] = []> = Routes extends readonly (infer Entry)[]
  ? Entry extends { readonly path: infer Path extends string }
    // a computed path stands for any rest of the path, its nested routes included
    ? string extends Path
      ? [...Prefix, ComputedRest]
      : [...Prefix, ...Segments<Path>] | (Entry extends { readonly children: infer Children } ? PatternsOf<Children, [...Prefix, ...Segments<Path>]> : never)
    : never
  : never;

/**
 * Joins segments with `/`, a computed path written `${string}`.
 */
type Joined<Parts extends readonly string[]> = Parts extends readonly [infer Head extends string, ...infer Tail extends string[]]
  ? Tail extends readonly [] ? (Head extends ComputedRest ? string : Head) : `${Head extends ComputedRest ? string : Head}/${Joined<Tail>}`
  : '';

/**
 * The patterns matching every path: parameters only, ending with `**` (`**`, `:lang/**`, the page not found). Checked
 * against them, every target would pass.
 */
type CatchAll<Parts> = Parts extends readonly [...`:${string}`[], '**'] ? Parts : never;

/**
 * The segments of the patterns a target is checked against, or a computed path when every pattern matches every path
 * (a table of catch-alls only, or of no route): nothing is checked then.
 */
type CheckedPatterns<Routes> = OrComputed<Exclude<PatternsOf<Routes>, CatchAll<PatternsOf<Routes>>>>;

/**
 * The patterns, or a computed path for none.
 */
type OrComputed<Patterns> = [Patterns] extends [never] ? [ComputedRest] : Patterns;

/**
 * The paths of the routes of a table from the root, joined (`users/:id`, `:lang/guide/**`), the routes holding nested
 * routes and the redirects included, the patterns matching every path (`**`, `:lang/**`) left out. `string` for a
 * table whose paths are computed, or when none is registered.
 *
 * @template Routes - The table, the registered one by default.
 */
export type RoutePattern<Routes = RegisteredRoutes> = Joined<CheckedPatterns<Routes>>;

/**
 * The names of the parameters of segments.
 */
type ParamNames<Parts> = Parts extends readonly [infer Head, ...infer Tail]
  ? (Head extends `:${infer Name}` ? Name : Head extends '**' ? '**' : never) | ParamNames<Tail>
  : never;

/**
 * The parameters of a path, by the names of its `:name` segments, `**` for the segments a `**` takes: what `params` of
 * a guard, of a preload and of a title holds for the route of that path. Any record for `string`.
 *
 * @template Path - The path of the route from the root, the paths of the routes above it joined (`:lang/users/:id`).
 *
 * @example
 * ```ts
 * type Params = RouteParams<':lang/users/:id'>; // { readonly lang: string; readonly id: string }
 * ```
 */
export type RouteParams<Path extends string> = string extends Path
  ? Readonly<Record<string, string>>
  : { readonly [Name in ParamNames<Segments<Path>>]: string };

/**
 * Tells whether a segment of a target matches one of a pattern: a parameter takes any segment, a static segment only
 * itself, which a segment computed by a template literal (`${string}`) never is.
 */
type SegmentMatches<Segment extends string, Pattern extends string> = Pattern extends `:${string}`
  ? true
  : string extends Segment ? false : Segment extends Pattern ? true : false;

/**
 * Tells whether the segments of a target match the ones of a pattern, a `**` or a computed path taking every segment
 * left.
 *
 * @template Prefix - Whether the target may match only the beginning of the pattern.
 */
type SegmentsMatch<Target extends readonly string[], Pattern extends readonly string[], Prefix extends boolean> = Pattern extends readonly [Rest, ...unknown[]]
  ? true
  : Target extends readonly [infer Head extends string, ...infer Tail extends string[]]
    ? Pattern extends readonly [infer PatternHead extends string, ...infer PatternTail extends string[]]
      ? SegmentMatches<Head, PatternHead> extends true ? SegmentsMatch<Tail, PatternTail, Prefix> : false
      : false
    : Prefix extends true ? true : Pattern extends readonly [] ? true : false;

/**
 * The first segment of a pattern a target is looked up by: never for a parameter, a `**` or a computed path, which take
 * any segment, `''` for the empty pattern.
 */
type StaticHead<Pattern> = Pattern extends readonly [infer Head extends string, ...unknown[]]
  ? Head extends `:${string}` | Rest ? never : Head
  : '';

/**
 * The patterns of a table by their first static segment, built once for a table: a target is matched only against the
 * patterns its first segment can match, not against every pattern.
 */
type PatternIndex<Patterns> = { [Pattern in Patterns as StaticHead<Pattern>]: Pattern };

/**
 * The first static segments of the patterns, the keys of {@link PatternIndex}, built once for a table.
 */
type StaticHeads<Patterns> = StaticHead<Patterns>;

/**
 * The patterns whose first segment takes any segment: a parameter, a `**`, a computed path.
 */
type AnyHeadPatterns<Patterns> = Patterns extends readonly [`:${string}` | Rest, ...unknown[]] ? Patterns : never;

/**
 * The patterns a target may match, by its first segment: the empty target may match every pattern (the beginning of
 * every route), a segment the patterns beginning with it, if static, and the ones beginning with any segment.
 */
type Candidates<Target extends readonly string[], Patterns> = Target extends readonly [infer Head extends string, ...unknown[]]
  ? AnyHeadPatterns<Patterns> | (Head extends StaticHeads<Patterns> ? PatternIndex<Patterns>[Head] : never)
  : Patterns;

/**
 * Tells whether the segments of a target match one of the patterns.
 */
type MatchesAny<Target extends readonly string[], Patterns, Prefix extends boolean> = Patterns extends readonly string[] ? SegmentsMatch<Target, Patterns, Prefix> : never;

/**
 * The path of a target, without its query and its fragment.
 */
type PathOf<Target extends string> = Target extends `${infer Path}?${string}` ? PathOf<Path> : Target extends `${infer Path}#${string}` ? Path : Target;

/**
 * The targets resolved against the URL shown, never checked: the empty one, a query, a fragment, a dot segment.
 */
type RelativeTarget = '' | '.' | '..' | `${'?' | '#'}${string}` | `${'.' | '..'}${'/' | '?' | '#'}${string}`;

/**
 * Checks a target against the patterns of the registered table.
 */
type Checked<Target extends string, Prefix extends boolean, Routes> = string extends Target
  ? Target
  : string extends RoutePattern<Routes>
    ? Target
    : Target extends RelativeTarget
      ? Target
      : true extends MatchesAny<Segments<PathOf<Target>>, Candidates<Segments<PathOf<Target>>, CheckedPatterns<Routes>>, Prefix> ? Target : `No route matches "${Target}"`;

/**
 * A target of `navigate`, `href`, `prefetch`, `back` and `@@routerLink`, checked against the table of
 * {@link Register}: a path of the application matching one of its routes (`/users/42`, `users/42?tab=posts`,
 * `` `/users/${id}` ``), else a type naming it (`No route matches "/user/42"`), which the target is not assignable to.
 *
 * Never checked: a `string` (a target computed at runtime, which the router still keeps in the application), a query,
 * a fragment, a dot segment, the empty target, and every target when no table is registered, a path is computed at its
 * root or every route is a catch-all. A path computed deeper takes any rest of the path below its parents, the other
 * routes still checked. A static segment is compared as written: `über-uns` does not match a route written `%C3%BCber-uns`. A `${string}`
 * stands for any one segment, though at runtime it may hold a `/` or nothing.
 *
 * @template Target - The target, inferred as its literal.
 * @template Routes - The table, the registered one by default.
 */
export type RouteTarget<Target extends string, Routes = RegisteredRoutes> = Checked<Target, false, Routes>;

/**
 * A target of `isActive`, checked as {@link RouteTarget} is, but for the beginning of a route being enough (`/docs`
 * holds `/docs/intro`, active without `exact`).
 *
 * @template Target - The target, inferred as its literal.
 * @template Routes - The table, the registered one by default.
 */
export type ActiveTarget<Target extends string, Routes = RegisteredRoutes> = Checked<Target, true, Routes>;
