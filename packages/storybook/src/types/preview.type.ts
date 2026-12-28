import type { ProjectAnnotations } from 'storybook/internal/types';
import type { XaendarRenderer } from './xaendar-renderer.type';

/**
 * The default export of `.storybook/preview.ts`: what every story shares.
 */
export type Preview = ProjectAnnotations<XaendarRenderer>;
