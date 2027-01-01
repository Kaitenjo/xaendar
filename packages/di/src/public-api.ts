// The type of the option `providers` of the fixtures of `@xaendar/core/testing`: a script declares it, which no import reaches
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./fixture-providers.d.ts" />
export * from './decorators/inject/inject.decorator';
export * from './decorators/provide-in/provide-in.decorator';
export * from './decorators/provide/provide.decorator';
export * from './models/di-token/di-token.model';
export type * from './types/class-provider.type';
export type * from './types/di-token-options.type';
export type * from './types/existing-provider.type';
export type * from './types/factory-provider.type';
export type * from './types/initializer-provider.type';
export type * from './types/inject-options.type';
export type * from './types/injector-providers-of.type';
export type * from './types/injector.type';
export type * from './types/merge-inject-options.type';
export type * from './types/optional-inject-options.type';
export type * from './types/provider.type';
export type * from './types/providers-of.type';
export type * from './types/token.type';
export type * from './types/value-provider.type';
export { createInjector, disposeProviders, inject, provideInitializer, provideOn, provideRoot, provideRootInitializer, resetRoot, waitForInitializers } from './utils/injector/injector.utils';
