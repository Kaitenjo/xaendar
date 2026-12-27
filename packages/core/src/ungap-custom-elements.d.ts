/**
 * The polyfill the applications load with `loadBuiltInElements` of `@xaendar/core/polyfills`: its package has no
 * declarations, without which their `import()` of it would not type-check.
 */
declare module '@ungap/custom-elements';
