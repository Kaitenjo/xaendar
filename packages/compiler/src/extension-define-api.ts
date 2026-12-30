/*
  What a compiler extension that reads no expression itself builds on, which `@xaendar/compiler/extension/define` exports: a
  part of `extension-api.ts` that loads no TypeScript. The language server, which holds a TypeScript of its own, loads the
  extensions of every project it opens: through the whole entry each project costs it a second one.

  N.B. No module reached from here may import `typescript` but for its types.
*/
export * from './costants/extension-api-version.constant';
export * from './extension/utils/define-extension/define-extension.utils';
export * from './extension/utils/element-data/element-data.utils';
export { IDENTIFIER, findContentEnd, findContentStart, isNotBlank, trimAsciiWhitespace } from './lexer/utils/chars/chars.utils';
export { getTemplateSpan } from './parser/utils/template-span/template-span.utils';
