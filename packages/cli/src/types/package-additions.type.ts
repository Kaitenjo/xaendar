/**
 * What a command adds to the `package.json` of a project, by name.
 */
export type PackageAdditions = Partial<Record<'dependencies' | 'devDependencies' | 'scripts', Record<string, string>>>;
