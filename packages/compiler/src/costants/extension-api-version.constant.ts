/**
 * The version of the API a compiler extension is written against (see `defineExtension`): an extension declaring another
 * one fails to load with a message naming both, instead of misbehaving when a stage calls a function of its that no
 * longer has the shape it expects.
 */
export const EXTENSION_API_VERSION = 1;
