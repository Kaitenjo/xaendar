import { createRegistry } from '../extension/utils/create-registry/create-registry.utils';

/**
 * The registry of a compilation without extensions, the one every stage takes when it is given none.
 */
export const EMPTY_REGISTRY = createRegistry([]);
