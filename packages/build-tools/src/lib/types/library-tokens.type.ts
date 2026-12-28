import type { DesignToken } from '@xaendar/design-tokens';

/**
 * The design tokens of a library, as its package publishes them.
 */
export type LibraryTokens = {
  /**
   * The stylesheet declaring them.
   */
  readonly css: string;
  /**
   * The tokens it declares, which the manifests list.
   */
  readonly tokens: readonly DesignToken[];
};
