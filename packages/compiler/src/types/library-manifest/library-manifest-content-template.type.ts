import type { ComponentContentTemplateMetadata } from '../component-content-template-metadata.type';
import type { LibraryManifestBinding } from './library-manifest-binding.type';

/**
 * A template a component of a compiled library reads from its content, as its manifest describes it: its `name`, the
 * `type` of the arguments the component renders it with (written as the type of an event is) and its `kind`.
 */
export type LibraryManifestContentTemplate = LibraryManifestBinding & Pick<ComponentContentTemplateMetadata, 'kind'>;
