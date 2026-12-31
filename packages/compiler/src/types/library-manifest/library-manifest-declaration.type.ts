import type { ClassTypeParameter } from '../class-type-parameter.type';
import type { ComponentParts } from '../component-parts.type';
import type { LibraryManifestBinding } from './library-manifest-binding.type';
import type { LibraryManifestContentTemplate } from './library-manifest-content-template.type';
import type { LibraryManifestInput } from './library-manifest-input.type';

/**
 * A component or a directive of a compiled library, as its manifest describes it.
 */
export type LibraryManifestDeclaration = {
  /**
   * Whether it is a component or a directive.
   */
  type: 'component' | 'directive';
  /**
   * The name of its class, in the module declaring it.
   */
  className: string;
  /**
   * The name the module declaring it exports its class with, when it is not the one of the class (`default`).
   */
  exportName?: string;
  /**
   * The tag name of the component, or the selector of the directive.
   */
  selector: string;
  /**
   * The tag of the native element a customized built-in element extends, whose `is` is its selector: absent for any other
   * component and for a directive.
   */
  extends?: string;
  /**
   * The path of the `exports` of the package leading to the module declaring it (`./button/button.xd.component`): an
   * application imports it for the module to define it.
   */
  module: string;
  /**
   * The declarations of the module, relative to the root of the package (`./button/button.xd.component.d.ts`).
   */
  types: string;
  /**
   * The type parameters of its class, if it is generic.
   */
  typeParameters?: ClassTypeParameter[];
  /**
   * Its inputs, the ones its host directives expose included.
   */
  inputs: LibraryManifestInput[];
  /**
   * Its events, the ones its host directives expose included.
   */
  events: LibraryManifestBinding[];
  /**
   * The templates a component reads from its content (`@Query.contentTemplate`), by name: absent for a directive, for
   * a component reading none, and for a manifest written before they were, whose templates are then not checked.
   */
  contentTemplates?: LibraryManifestContentTemplate[];
  /**
   * The rendering on the server of a component declaring `ssr: { render: false }`, which renders only in the browser.
   */
  ssr?: { render: false, hydrate?: string };
  /**
   * The parts a component exposes to `::part()`, as its template declares them: absent for a directive, and for a
   * manifest written before the parts were.
   */
  parts?: ComponentParts;
  /**
   * Whether the browser takes a component for a field of a form, by a host directive or a static `formAssociated`, its own
   * or inherited: the library with a component extending it reads it here. Absent for any other.
   */
  formAssociated?: true;
};
