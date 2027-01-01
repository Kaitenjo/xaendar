---
paths:
  - "packages/eslint-plugin/**"
---

# @xaendar/eslint-plugin

ESLint rules for the TypeScript code of the applications. A mistake in a template is no rule: it goes in the compiler or in `language-core` (`getBindingDiagnostics`, `getTemplateLintWarnings`), which the build and the editor share. It serves a project using `@xaendar/reactivity` alone too, so its peer `typescript` starts at 5.9.3, on which every rule reports the same (none reads `strict`, off by default before TypeScript 6: `no-uncalled-signal` asks the types whether they tell `undefined`), and ends where the one of typescript-eslint does.

- One folder per rule (`rules/<name>`), listed in `plugin/plugin.ts`, all on in `configs.recommended`; a new one has its section, with the anchor of its name, in the page `tools/eslint` of the site, the `url` of the rule.
- A signal is recognized by its shape (`isSignalType`: callable, with `get`), never by the name of a type; the functions tracking what they read by their import from `@xaendar/*` (`TRACKING_FUNCTIONS` of `utils/reactive-functions`: a new one of a package goes there), `effect()` of an owner by the class or the type declaring it.
- `require-owner` recognizes a component by what declares its `effect()` (`isComponentType`), never by the name of its base. Deliberate: it reports the imported `effect()` in a component even when its result is used, since only `this.effect()` is right there; a missing `owner` is left to TypeScript. An example of the site showing the mistake turns the rule off on its line, with the reason: `eslint.config.mjs` declares the name of the rule for it.
- `no-nested-effect` reports only an effect whose disposer nobody receives (`isDropped`). What the callback of the effect itself returns is lost, as what a `forEach` is given: `effect(() => effect(…))` is reported, `onCleanup(effect(…))`, an assignment and a `map` whose result is used are not.
- `visitSynchronousCode` walks what a function runs at once: the callbacks of the array methods and of `untracked` are entered, a listener, a timer or any other function is not.
- A rule asking whether a read is tracked in an effect or a `computed` uses `visitTrackedCode`, which follows the paths of the code: after an `await`, or a `yield` of the generator given to a `fromAsyncIterable`, nothing is tracked (`awaited`: on no path, on some, on every one).
- N.B. Deliberate: a rule prefers missing a case to reporting code that is right. An effect writing a constant or a clamped value (`Math.min`, `%`, `&`, `|`) into the signal it reads is right (the runtime does not rerun an effect for its own write); so are a countdown (a signal read in a condition, then written after an `await`), an element or an instance held by a signal and changed, and `createComponent`, the `dispatch` of an output and the `set` of a model in an effect (they run untracked). Before changing a rule, run it on the packages and on `src/docs`.
- `no-uncalled-signal` reports `length` and `name` of a signal only where a signal is (a text, a condition): in a comparison or an assignment the types of the signals make them an error already.
- A fix is automatic only when the result is what the code meant (`no-uncalled-signal` in a text); any other is a suggestion, as the call in a condition, which may ask whether a signal created at its first use is there.
- Specs lint a code in memory with the types of the packages (`testing/lint.testing.ts`), with ESLint's own `Linter`: `@typescript-eslint/rule-tester` is not needed.
