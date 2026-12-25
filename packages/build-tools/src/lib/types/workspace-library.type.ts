import type { XaendarLibraryOptions } from './xaendar-library-options.type';

/**
 * A library of the workspace, its options resolved: its folder, its entry and the modules of its secondary entries as
 * absolute paths with forward slashes, and the defaults of the options it leaves out. `strictEvents` stays unset when
 * the library does not declare it (the option of the project applies), and so do `entries`, `wrappers` and `tokens`.
 */
export type WorkspaceLibrary = Required<Omit<XaendarLibraryOptions, 'strictEvents' | 'entries' | 'wrappers' | 'tokens'>> & Pick<XaendarLibraryOptions, 'strictEvents' | 'entries' | 'wrappers' | 'tokens'>;
