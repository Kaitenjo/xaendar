import { type CheckWithResult, checkWith } from '@xaendar/compiler/testing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { routerExtension } from '../constants/router-extension.constant';

/**
 * The root of the repository.
 */
export const REPOSITORY = resolve(import.meta.dirname, '../../../../..').replaceAll('\\', '/');

/**
 * The aliases of the repository, made absolute: a project outside of it checked with them uses the sources of the packages.
 *
 * @returns The `paths` of the options of TypeScript.
 */
export function repositoryPaths(): Record<string, string[]> {
  const { compilerOptions: { paths } } = JSON.parse(readFileSync(`${REPOSITORY}/tsconfig.json`, 'utf-8')) as { compilerOptions: { paths: Record<string, string[]> } };
  return Object.fromEntries(Object.entries(paths).map(([alias, targets]) => [alias, targets.map(target => `${REPOSITORY}/${target.replace(/^\.\//, '')}`)]));
}

/**
 * The declaration registering the constant `routes` of a module for the types of the router.
 */
export const REGISTER = 'declare module \'@xaendar/router\' { interface Register { readonly routes: typeof routes } }';

/**
 * The start of a module of routes: `Page` and `defineRoutes`.
 */
export const HEADER = 'import { defineRoutes } from \'@xaendar/router\';\ndeclare class UserPage extends HTMLElement {}\ndeclare const Page: CustomElementConstructor;\n';

/**
 * The two directives taking a target, typed as the real ones, which the specs of this folder check apart: the real ones need
 * the whole of the core.
 */
const DIRECTIVES = `
import { BaseDirective, Directive, Property, type InputSignal } from '@xaendar/core';
import type { RouteTarget } from '@xaendar/router';
@Directive({ selector: 'routerLink' })
export class RouterLinkDirective<const To extends string = string> extends BaseDirective {
  @Property(null) public accessor to!: InputSignal<RouteTarget<To> | null>;
  @Property('') public accessor activeClass!: InputSignal<string>;
}
@Directive({ selector: 'prefetch' })
export class PrefetchDirective<const To extends string = string> extends BaseDirective {
  @Property(null) public accessor to!: InputSignal<RouteTarget<To> | null>;
}
`;

/**
 * Checks a template using the directives of the router in a project registering a table of routes, against the types of the
 * router of the repository.
 *
 * @param template - The template, without its imports.
 * @param routes - The module of the routes (`src/app.routes.ts`), or the files of the project by path.
 * @param members - The members of the component.
 * @param extension - Whether the extension of the router is there.
 * @returns What `checkWith` finds, with the text of the template checked.
 */
export async function checkTargets(template: string, routes: string | Record<string, string>, members = '', extension = true): Promise<CheckWithResult & { source: string }> {
  const source = `@import { RouterLinkDirective, PrefetchDirective } from '@xaendar/router-directives';\n${template}`;
  const paths = repositoryPaths();
  const result = await checkWith(extension ? [routerExtension] : [], source, {
    members,
    files: {
      'node_modules/@xaendar/router-directives/package.json': '{ "name": "@xaendar/router-directives", "types": "./index.ts" }',
      'node_modules/@xaendar/router-directives/index.ts': DIRECTIVES,
      'globals.ts': `/// <reference path="${REPOSITORY}/packages/signals/src/globals.d.ts" />\nexport {};\n`,
      ...typeof routes === 'string' ? { 'src/app.routes.ts': routes } : routes
    },
    compilerOptions: { paths: { '@xaendar/router': paths['@xaendar/router'], '@xaendar/di': paths['@xaendar/di'] } }
  });
  return { ...result, source };
}
