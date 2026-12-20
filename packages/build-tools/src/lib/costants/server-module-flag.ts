/**
 * Query flag of the specifier of a template or style module compiled for the server whatever the environment loading
 * it: the specs of the browser import it besides the module of the browser (see the `transform` hook). It follows the
 * members of a template module, and precedes the path of a style module, which is read up to the end of the id.
 */
export const SERVER_MODULE_FLAG = 'server';
