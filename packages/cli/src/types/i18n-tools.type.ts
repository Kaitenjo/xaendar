/**
 * What the CLI uses of `@xaendar/i18n/compiler`, which it imports from the project (see `loadI18nTools`), never from its
 * own dependencies.
 */
export type I18nTools = typeof import('@xaendar/i18n/compiler');
