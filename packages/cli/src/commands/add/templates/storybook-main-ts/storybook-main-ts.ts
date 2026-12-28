/**
 * Generates the content of `.storybook/main.ts`.
 *
 * @param folders - The folders holding the stories, relative to the project.
 * @returns The content of the file.
 */
export function storybookMainTs(folders: readonly string[]): string {
  return `import type { StorybookConfig } from '@xaendar/storybook';

const config: StorybookConfig = {
  framework: '@xaendar/storybook',
  stories: [${folders.map(folder => `'../${folder}/**/*.stories.ts'`).join(', ')}],
  addons: ['@storybook/addon-docs']
};

export default config;
`;
}
