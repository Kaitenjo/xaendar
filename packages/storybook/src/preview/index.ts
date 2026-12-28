import { enhanceArgTypes } from 'storybook/internal/docs-tools';
import { extractArgTypes, extractComponentDescription } from './arg-types.utils';

export { render, renderToCanvas } from './render.utils';

/**
 * Gives every story the controls of the inputs of its component.
 */
export const argTypesEnhancers = [enhanceArgTypes];

/**
 * What tells Storybook the inputs, the events and the rest of a component.
 */
export const parameters = { docs: { extractArgTypes, extractComponentDescription } };
