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
 * The key of the patterns whose next segment is a parameter, in the tree of the patterns: no segment holds a slash.
 */
type ParamKey = '/param';

/**
 * The key of the patterns whose next segment takes every segment left: a `**` or a computed path.
 */
type RestKey = '/rest';

/**
 * The key of the pattern with no segment left.
 */
type EndKey = '/end';

/**
 * The key of a pattern by its next segment: the segment itself when it is static. The union of the keys for the patterns
 * of a table.
 */
type KeyOf<Pattern> = Pattern extends readonly [infer Head extends string, ...unknown[]]
  ? Head extends Rest ? RestKey : Head extends `:${string}` ? ParamKey : Head
  : EndKey;

/**
 * The segments of a pattern after its next one.
 */
type TailOf<Pattern> = Pattern extends readonly [unknown, ...infer Tail] ? Tail : never;

/**
 * What is left of the patterns after their next segment, by the key of that segment, built once for the same patterns: a
 * target is matched against the patterns its segments lead to, not against every pattern of the table, wherever the
 * segments telling them apart are (`:lang/users`, `admin/users`).
 */
type Branches<Patterns> = { [Pattern in Patterns as KeyOf<Pattern>]: TailOf<Pattern> };

/**
 * Tells whether the segments of a target match one of the patterns. A parameter takes any segment, a static segment only
 * itself, which a segment computed by a template literal (`${string}`) never is, a `**` or a computed path every segment
 * left.
 *
 * @template Prefix - Whether the target may match only the beginning of a pattern.
 */
type MatchesAny<Target extends readonly string[], Patterns, Prefix extends boolean> = RestKey extends KeyOf<Patterns>
  ? true
  : Target extends readonly [infer Head extends string, ...infer Tail extends string[]]
    ? (ParamKey extends KeyOf<Patterns> ? MatchesAny<Tail, Branches<Patterns>[ParamKey], Prefix> : false) extends true
      ? true
      : Head extends KeyOf<Patterns> ? MatchesAny<Tail, Branches<Patterns>[Head], Prefix> : false
    : Prefix extends true ? true : EndKey extends KeyOf<Patterns> ? true : false;

/**
 * The path of a target, without its query and its fragment.
 */
type PathOf<Target extends string> = Target extends `${infer Path}?${string}` ? PathOf<Path> : Target extends `${infer Path}#${string}` ? Path : Target;

/**
 * The targets resolved against the URL shown, never checked: the empty one, a query, a fragment, a dot segment.
 */
type RelativeTarget = '' | '.' | '..' | `${'?' | '#'}${string}` | `${'.' | '..'}${'/' | '?' | '#'}${string}`;

/**
 * The paths of the patterns with nothing to fill in, from the root of the application.
 */
type StaticPath<Pattern extends string> = string extends Pattern ? never : Pattern extends `${string}:${string}` | `${string}**` ? never : `/${Pattern}`;

/**
 * Checks a target against the patterns of the registered table. A path {@link ProposedTarget} proposes is accepted
 * without matching it: TypeScript checks each of them wherever a target is inferred.
 */
type Checked<Target extends string, Prefix extends boolean, Routes> = string extends Target
  ? Target
  : string extends RoutePattern<Routes>
    ? Target
    : Target extends RelativeTarget | StaticPath<RoutePattern<Routes>>
      ? Target
      : MatchesAny<Segments<PathOf<Target>>, CheckedPatterns<Routes>, Prefix> extends true ? Target : `No route matches "${Target}"`;

/**
 * What the target of `navigate`, `href`, `isActive`, `prefetch` and `back` extends: any string, which the editor completes
 * with the paths of the routes that have no parameter (`/users`, `/users/new`), none when no table is registered or a
 * path is computed at its root. {@link RouteTarget} decides what is refused.
 *
 * @template Routes - The table, the registered one by default.
 */
// `string & {}`: with `string` TypeScript would reduce the union to it, and propose nothing
export type ProposedTarget<Routes = RegisteredRoutes> = (string & {}) | StaticPath<RoutePattern<Routes>>;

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
