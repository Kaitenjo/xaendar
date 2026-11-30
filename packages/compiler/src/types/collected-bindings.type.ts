import type { ComponentPropertyMetadataWithSpan } from '../models/component-property-metadata-with-span/component-property-metadata-with-span.model';
import type { ComponentContentTemplateMetadata } from './component-content-template-metadata.type';
import type { ComponentEventMetadata } from './component-event-metadata.type';

/**
 * The `@Property` and `@Event` accessors of a class collected so far, own and inherited, and its queries of content
 * templates.
 */
export type CollectedBindings = {
  /**
   * The properties, keyed by their alias or name.
   */
  readonly properties: Map<string, ComponentPropertyMetadataWithSpan>;
  /**
   * The events, keyed by name.
   */
  readonly events: Map<string, ComponentEventMetadata>;
  /**
   * The templates the class reads from its content, keyed by the name of the template.
   */
  readonly contentTemplates: Map<string, ComponentContentTemplateMetadata>;
};
