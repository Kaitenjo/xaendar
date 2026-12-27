/**
 * What the keyword written after a `@` starts:
 * - `block`: something rendered where it is written, a block or the content of a template (`@if`, `@render`);
 * - `branch`: what belongs to the block before it or around it (`@else`, `@case`);
 * - `statement`: what renders nothing (`@let`, `@import`).
 */
export type KeywordRole = 'block' | 'branch' | 'statement';
