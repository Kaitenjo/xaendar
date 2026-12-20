/**
 * How a component registers what it renders with, as `injectTemplate` writes it.
 */
export type RenderRegistration = {
  /**
   * The runtime function registering the render function and the stylesheet.
   */
  readonly define: string;
  /**
   * The package exporting it.
   */
  readonly module: string;
  /**
   * The export of the style module holding the stylesheet.
   */
  readonly styleExport: string;
  /**
   * The name the render function is imported under, after `__<class>_`: `render` when omitted. The specs of the browser
   * import the render of the server too, under another name (see the `transform` hook).
   */
  readonly renderName?: string;
};