/**
 * Generates the content of `.storybook/preview.ts`.
 *
 * @param styles - The path of the global stylesheet of the project, relative to it, when it has one.
 * @returns The content of the file.
 */
export function storybookPreviewTs(styles: string | undefined): string {
  // The types of Vite let TypeScript accept the import of a stylesheet
  return `${styles ? '/// <reference types="vite/client" />\n' : ''}import type { Preview } from '@xaendar/storybook';
${styles ? `import '../${styles}';\n` : ''}
const preview: Preview = {
  // A page of reference for every component with stories
  tags: ['autodocs']
};

export default preview;
`;
}
