import type { ComponentMetadata, DirectiveMetadata } from '@xaendar/compiler';

/**
 * What is kept of a component or of a directive declared in a project, whether a template imports it or not: what the
 * completions propose it with and a selector used twice is found by. The other metadata hold the nodes of their class,
 * and with them the whole syntax tree of the file, which must not stay in memory for every file of a project.
 */
export type DeclarationSummary =
  | Pick<ComponentMetadata, 'type' | 'className' | 'selector' | 'modulePath' | 'extends' | 'templateUrl'>
  | Pick<DirectiveMetadata, 'type' | 'className' | 'selector' | 'modulePath'>;
