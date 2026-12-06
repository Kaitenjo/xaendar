import type { ComponentPropertyMetadata } from '../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ComponentContentTemplateMetadata } from './component-content-template-metadata.type';
import type { ComponentEventMetadata } from './component-event-metadata.type';

/**
 * The `@Property` and `@Event` accessors of a class collected so far, own and inherited, and its queries of content
 * templates.
 */
export type CollectedBindings = {
  /**
   * The properties, keyed by their alias or name: a `ComponentPropertyMetadataWithSpan` when read from a decorator, which
   * tells where to report a conflict; inherited from a base class of a compiled library otherwise.
   */
  readonly properties: Map<string, ComponentPropertyMetadata>;
  /**
   * The events, keyed by name.
   */
  readonly events: Map<string, ComponentEventMetadata>;
  /**
   * The templates the class reads from its content, keyed by the name of the template.
   */
  readonly contentTemplates: Map<string, ComponentContentTemplateMetadata>;
  /**
   * Whether the class reads content templates the compiler can't name (see `unknownContentTemplates` of `ComponentMetadata`).
   */
  unknownContentTemplates: boolean;
};
