/**
 * The format of the compiled libraries this version of Xaendar writes and reads (`schemaVersion` of their manifest): the
 * fields of the manifest, and the shape of the code their templates are compiled to, which the runtime of `@xaendar/core`
 * renders. It goes up when either changes so that the packages built before no longer work.
 *
 * N.B. A number of its own rather than the version of Xaendar: most releases run the libraries of the previous ones.
 */
export const LIBRARY_FORMAT = 2;
