import type { ExtensionDirectiveArgument, ExtensionModuleCheckContext, ExtensionProject, ExtensionTypescript } from '@xaendar/compiler/extension';

/*
  The types of TypeScript the extension names, taken from the ones of the compiler: the package neither imports nor declares
  `typescript`, which the tool running the extension gives it.
*/

/**
 * TypeScript, as the tool gives it.
 */
export type Typescript = ExtensionTypescript;

/**
 * A program of TypeScript.
 */
export type Program = ExtensionProject['program'];

/**
 * The checker of a program.
 */
export type TypeChecker = ExtensionProject['checker'];

/**
 * A file of a program, or parsed alone.
 */
export type SourceFile = ExtensionModuleCheckContext['sourceFile'];

/**
 * An expression.
 */
export type Expression = NonNullable<ExtensionDirectiveArgument['expression']>;

/**
 * Any node of a syntax tree.
 */
export type Node = Expression['parent'];

/**
 * The properties of an object literal.
 */
export type ObjectProperties = ReturnType<Typescript['factory']['createObjectLiteralExpression']>['properties'];

/**
 * A type, as the checker knows it.
 */
export type Type = ReturnType<TypeChecker['getTypeAtLocation']>;

/**
 * The type of a template literal (`/users/${string}`), given as the texts around the types of its parts.
 */
export type TemplateLiteralType = Type & { readonly texts: readonly string[], readonly types: readonly Type[] };
