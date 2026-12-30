/**
 * Generates the content of `.storybook/tsconfig.json`, which gives the configuration of Storybook the options of the project, its
 * `paths` included (`@/*`), in a project of its own: the one of the application holds only the sources, and the build
 * type-checks what it holds.
 *
 * @returns The content of the file.
 */
export function storybookTsconfigJson(): string {
  return `{
  "extends": "../tsconfig.json",
  "include": ["**/*.ts"]
}
`;
}
