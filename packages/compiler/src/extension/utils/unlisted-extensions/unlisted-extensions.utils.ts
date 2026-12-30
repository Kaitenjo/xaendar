/**
 * Describes the packages whose compiler extension a project does not list, for the tool loading the extensions to warn of
 * them: the syntax they add to the templates is an error meanwhile, and a package that never had an extension may have
 * got one in its last version.
 *
 * @param unlisted - The names of the packages (see `LoadedCompilerExtensions.unlisted`).
 * @returns The message, `undefined` when there is none.
 */
export function describeUnlistedExtensions(unlisted: readonly string[]): string | undefined {
  if (!unlisted.length) {
    return undefined;
  }

  const [verb, them] = unlisted.length === 1 ? ['provides a compiler extension that is', 'it'] : ['provide compiler extensions that are', 'them'];
  return `${unlisted.join(', ')} ${verb} not loaded, since an extension runs code while the project is built: list ${them} in compilerExtensions of xaendar.json if the templates of the project need ${them}, "compilerExtensions": ${JSON.stringify(unlisted)}`;
}
