import type { ServerRenderFunction } from './server-render-function.type';

/**
 * What the server renders a component with.
 */
export type ServerRenderDefinition = {
  /**
   * The function rendering the template of the component.
   */
  readonly render: ServerRenderFunction;
  /**
   * The CSS of the stylesheet of the component, written as it is in a `<style>` of its shadow root (the end tag it could
   * hold is escaped already), if it declares any style.
   */
  readonly css?: string;
  /**
   * The URLs of the files the browser loads to hydrate the component, as the build of the browser named them, if the
   * pages do not load them all by themselves.
   */
  readonly modules?: readonly string[];
};
