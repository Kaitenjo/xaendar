/**
 * Inputs needed to compile a template module, decoded from its resolved id.
 */
export type TemplateModuleRequest = {
  /**
   * Path of the template file, as the id holds it: absolute, or from the root of Vite.
   */
  readonly templatePath: string;
  /**
   * Signal members of the component classes sharing this template module.
   */
  readonly signals: string[];
  /**
   * Members of the component classes sharing this template module named like a global identifier.
   */
  readonly shadowingMembers: string[];
  /**
   * Whether the module renders the template on the server whatever the environment loading it: the module the specs of
   * the browser import besides the one of the browser (see `createTemplateModuleSpecifier`).
   */
  readonly server?: true;
};
