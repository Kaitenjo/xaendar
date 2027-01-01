import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `effect-api.ts`, shown by the page signals/effects.
 */
export const EFFECT_API: SourceFile = {
  name: 'effect-api.ts',
  lang: 'ts',
  code: `import { effect } from '@xaendar/reactivity';

/**
 * Stops the effect for good when called.
 */
const dispose = effect(() => {
  console.log('count is', count());   // runs now, then after every change of count
}, {
  onBeforeRun: () => {},             // before every run, the first one included
  onAfterRun: () => {},              // after every run, even when it throws
  onCleanup: () => {}                // once, when the effect is disposed
});

dispose();`
};

/**
 * The snippet `infinite-loop.ts`, shown by the API reference of reactivity and the page signals/effects.
 */
export const INFINITE_LOOP: SourceFile = {
  name: 'infinite-loop.ts',
  lang: 'ts',
  code: `// ✗ Each effect writes the signal the other one reads, a new value every time: they run each other forever.
//   "Effects never settle" is reported, and the page spends its time running them.
this.effect(() => this.rows.set(this.columns() + 1));
this.effect(() => this.columns.set(this.rows() + 1));

// ✓ update() reads the previous value without tracking it: the effect does not depend on log.
this.effect(() => {
  this.log.update(log => [...log, \`seen \${this.other()}\`]);
});`
};

/**
 * The snippet `scroll-to-end.ts`, shown by the page signals/effects.
 */
export const SCROLL_TO_END: SourceFile = {
  name: 'scroll-to-end.ts',
  lang: 'ts',
  code: `// In onInit, with log a @Query.refRequired of the list
this.effect(() => {
  // Read here, so that the effect runs at every change
  this.messages();

  // Every effect has run: the new messages are in the page
  queueMicrotask(() => {
    const log = this.log();
    log.scrollTop = log.scrollHeight;
  });
});`
};

/**
 * The snippet `nested-effects.ts`, shown by the page signals/effects.
 */
export const NESTED_EFFECTS: SourceFile = {
  name: 'nested-effects.ts',
  lang: 'ts',
  code: `// ✗ Each room adds an effect reading the messages, and the ones of the rooms before still run.
this.effect(() => {
  const room = this.room();
  this.effect(() => showMessages(room, this.messages()));
});

// ✓ One effect reading both signals.
this.effect(() => showMessages(this.room(), this.messages()));

// ✓ When a change must start the inner one again: onCleanup stops the one before.
watch(this.room, (room, previous, onCleanup) => {
  const chart = openChart(room);
  const stop = this.effect(() => chart.draw(this.messages()));
  onCleanup(() => {
    stop();
    chart.close();
  });
}, { owner: this, immediate: true });`
};
