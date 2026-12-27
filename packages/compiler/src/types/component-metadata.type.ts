import type { ComponentPropertyMetadata } from '../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ClassTypeParameter } from './class-type-parameter.type';
import type { ComponentContentTemplateMetadata } from './component-content-template-metadata.type';
import type { ComponentDeclaration } from './component-declaration.type';
import type { ComponentEventMetadata } from './component-event-metadata.type';
import type { ComponentParts } from './component-parts.type';
import type { MetadataScope } from './metadata-scope.type';

/**
 * Metadata for a web component extracted from the @WebComponent decorator.
 */
export type ComponentMetadata = {
  /**
   * The type identifier for component metadata.
   */
  type: 'component';
  /**
   * Component class name.
   */
  className: string;
  /**
   * The name its module exports the class with, when it is not the one of the class: `default`
   * (`export default class Card`), or the one an `export { Card as UiCard }` gives it.
   */
  exportName?: string;
  /**
   * Path of the file declaring the class, as it was read (e.g. `/src/card/card.xd.component.ts`): the module whose
   * evaluation defines the component, which the generated code imports, and the module the type-check references the
   * class through. A component imported through a barrel (`export * from './card/card.xd.component'`) keeps the file
   * declaring it, not the barrel.
   */
  modulePath: string;
  /**
   * The path the generated code imports the module with, for a component of a compiled library: the bundler resolves it
   * like the imports of the application, to the code of the package rather than to its declarations (`modulePath`).
   * Absent for a file of the project, imported by `modulePath`.
   */
  importPath?: string;
  /**
   * HTML element selector (tag name), unique across every component: a custom element name can be defined only once.
   * The `is` attribute of a customized built-in element, whose tag is {@link extends}.
   */
  selector: string;
  /**
   * The tag of the native element a customized built-in element extends (`extends` of `@WebComponent`): templates write
   * it `<button is="copy-button">`. Absent for an autonomous custom element, whose tag is its selector.
   */
  extends?: string;
  /**
   * The URLs of the style files of the component (CSS or similar), in their order: the one of a `styleUrl` string, or
   * the ones of a `styleUrl` array.
   */
  styleUrls?: readonly string[];
  /**
   * URL to the component's HTML template file. Absent for a customized built-in element without a template, which
   * renders nothing: its content is the one its tag holds.
   */
  templateUrl?: string;
  /**
   * Component input properties metadata.
   */
  properties: Map<string, ComponentPropertyMetadata>;
  /**
   * Component output events metadata.
   */
  events: Map<string, ComponentEventMetadata>;
  /**
   * The templates the component reads from its content (`@Query.contentTemplate`), keyed by the name of the template.
   * Absent when it reads none.
   */
  contentTemplates?: Map<string, ComponentContentTemplateMetadata>;
  /**
   * Whether the component may read content templates `contentTemplates` leaves out: a query naming its template
   * otherwise than with a string (a constant), a base class the compiler cannot read (a mixin of a compiled package), or one of
   * a compiled library whose manifest describes none. A template given under a name it doesn't know is then not rejected.
   */
  unknownContentTemplates?: true;
  /**
   * The type parameters of the class, if it is generic. The types of its properties and events are written in
   * terms of them, so that the type-check instantiates the class with the types the template gives them.
   */
  typeParameters?: ClassTypeParameter[];
  /**
   * What the code rendering on the server needs of a component declaring `ssr: { render: false }`, which renders only in
   * the browser: the trigger of its `ssr.hydrate`, if any.
   */
  clientOnly?: { hydrate?: string };
  /**
   * The parts the component exposes to `::part()`, for a component of a compiled library, read from its manifest: the
   * ones of a component of the project are read from its template, which can change without its class (see
   * `getComponentParts` of `@xaendar/language-core`). Absent when they are not known.
   */
  parts?: ComponentParts;
  /**
   * The scope a template uses the component through (`<legacy:acme-button>`): set only on the copy of the metadata the
   * template finds by the qualified selector, which {@link selector} holds then (see `resolveTemplateImports`).
   */
  scope?: MetadataScope;
  /**
   * TypeScript AST nodes related to the component, including the class declaration and its decorator.
   * These nodes are useful for forward operations without needing to re-parse the source file to extract them.
   */
  typescriptNodes: ComponentDeclaration;
};
