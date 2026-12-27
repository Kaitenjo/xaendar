import { getOrInsertComputed } from '@xaendar/common';
import { removeVirtualFile } from '@xaendar/language-core';

/**
 * The type-check shims of the templates, by the path of the component file they check: one per component, a file
 * declaring several components having several (see `createShim`).
 */
const componentShims = new Map<string, Set<string>>();

/**
 * Registers the type-check shim of a component.
 *
 * @param componentPath - Absolute path of the component file.
 * @param shimPath - Path of the shim.
 */
export function registerShim(componentPath: string, shimPath: string): void {
  getOrInsertComputed(componentShims, componentPath, () => new Set()).add(shimPath);
}

/**
 * Removes the type-check shims of the components of a file from the language service, e.g. when the file, a template
 * or a stylesheet of its components is deleted, or when the file is compiled again, which may declare other classes.
 *
 * @param componentPath - Absolute path of the component file.
 */
export function removeShims(componentPath: string): void {
  const shims = componentShims.get(componentPath);
  if (!shims) {
    return;
  }

  for (const shimPath of shims) {
    removeVirtualFile(shimPath);
  }

  componentShims.delete(componentPath);
}
