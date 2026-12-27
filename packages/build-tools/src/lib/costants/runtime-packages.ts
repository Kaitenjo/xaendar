/**
 * The packages of Xaendar keeping state at module level where an application runs (the registries of `@xaendar/core`, the
 * queue of the effects of `@xaendar/reactivity`, the providers of the root of `@xaendar/di`, the options of
 * `provideHttp`…). A page holds one copy of each (`resolve.dedupe`), at the version of the compiler, whose code calls their
 * helpers.
 *
 * N.B. The others, as `@xaendar/common` and `@xaendar/internals`, stay out: each package brings its version of them, and
 * the one found from the project may be of another application of the workspace.
 */
export const RUNTIME_PACKAGES = [
  '@xaendar/core',
  '@xaendar/reactivity',
  '@xaendar/signals',
  '@xaendar/ssr',
  '@xaendar/di',
  '@xaendar/router',
  '@xaendar/router-directives',
  '@xaendar/http',
  '@xaendar/i18n',
  '@xaendar/forms',
  '@xaendar/directives'
];
