import type { ClassLikeDeclaration } from 'typescript';
import type { ComponentPropertyMetadataWithSpan } from '../models/component-property-metadata-with-span/component-property-metadata-with-span.model';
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
  /**
   * Told of two properties a template binds by the same name, the first one kept; without it the collection throws.
   *
   * @param name - The name, the alias of one of them or both.
   * @param first - The property collected first, of a base class when the other one is not.
   * @param second - The property declared after it.
   * @param declaration - The class declaring the second one.
   */
  readonly onConflict?: (name: string, first: ComponentPropertyMetadata, second: ComponentPropertyMetadataWithSpan, declaration: ClassLikeDeclaration) => void;
};
