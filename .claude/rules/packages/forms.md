---
paths:
  - "packages/forms/**"
---

# @xaendar/forms

Split as Angular splits a `ControlValueAccessor` from `ngModel`/`formControl`: `FormAssociatedDirective` makes a component a field of the native forms (form-associated custom elements); `FormFieldDirective` adds Angular's states, validators and errors to any field, native or such a component. Plus the standard validators (`utils/validators`, exported one by one, no namespace).

Build and specs: as `@xaendar/directives` (see `directives.md`).

## Validators and errors

- A validator is Angular's: `(value: unknown) => FormValidityErrors | undefined`. Names are `ValidityState` flags or one's own: on a component a native name sets its flag, another `customError`; on a native field the first error goes to `setCustomValidity()`. Standard validators: factories with an optional last `message` (English default), limits and patterns as `ValueOrGetter`; empty values pass all but `required` (`isEmpty`, and `lengthOf` for the lengths, read the kind of a value: a text, an array, a `FileList` where the DOM has one, a `Set`/`Map`; never a `length` or a `size` any object may have); text patterns are anchored and compiled with the `v` flag, as the `pattern` attribute (one the flag rejects lets any value pass).
- The browser takes no empty message for an error (`setCustomValidity('')` is valid, `ElementInternals.setValidity` throws): what it is given goes through `validityMessage`, the first message that is not empty, else `DEFAULT_MESSAGE`.
- `findFormErrors` returns the shared frozen `NO_FORM_ERRORS` when there is none, so a validity computed again with no error is not a change.

## FormAssociatedDirective

- A host directive of the component. Declaring the native form callbacks makes `@WebComponent` set the static `formAssociated` and forward them (`_applyHostCallbacks` of core): no flag anywhere. `internals` is `null` on the server. `setValue` can be called once (a second call throws); its source is kept in a signal and exposed as `source` for `FormFieldDirective`, so what reads it before `setValue` (a field directive starting first, a component hydrated later) follows it; the directive's own code reads it `untracked` outside its effect.
- One effect, started in `afterRender` (the component gives its value in its `onInit`, after its host directives start); the directive's `onDestroy` forgets the source, so a reconnection sets it again, also after a first render that threw, which never started the effect. `_initialSource` keeps the value a reset writes back when the same signal is given again (a native field moved keeps its default value), writes the value, then the validators' errors and the validity, in that order, so the form never holds the previous value with the new validity. It never reads a signal after writing it (a computed writing then reading a source warns of `computing → dirty`).
- The custom errors are a plain field: `setCustomErrors` writes the validity at once, `untracked`, so `FormFieldDirective`'s effect calling it follows neither the own errors nor the anchor, and the component's validators do not run again.

## FormFieldDirective

- A template directive (selector `formField`), reached with `@Query.ref(name, { read: FormFieldDirective })`. `onInit` picks its `FormFieldTarget` once: `ComponentFieldTarget` (a `CustomElement` with `FormAssociatedDirective` among its host directives, a subclass of it included: `findBridge` with `instanceof`, never `hostDirectives.get` keyed by the exact class) or `NativeFieldTarget` (`isNativeFormField`, by the tag `input`/`select`/`textarea`, never by duck typing: a component with its own `setCustomValidity` is not one); anything else throws. A native field's value is read when the directive starts, again in a microtask (the options of a `<select>` and the text of a `<textarea>` render after the directive starts), on `input`/`change`, after the reset, when an attribute of `OBSERVED_ATTRIBUTES` changes (a `MutationObserver`: bindings write `value`/`checked` as attributes), or `disabled` on a `<fieldset>` holding it when the directive started (`FIELDSET_OPTIONS`), and, for a radio, at a `change` of another radio of its group (heard on its root node, `change` not being composed); each read bumps `_reads`, which `ownErrors` reads, since the validity has no signal. Targets have `destroy()`, called by `onDestroy`. N.B. never put fields or branches of one kind of field in the directive: they go in its target.
- A field the browser leaves out of the validation (`willValidate()` of the target: the native `willValidate`, `!disabled()` for a component) has no errors: the validators are not run, the custom errors are removed, `valid` is `true`, as Angular's disabled control and the `validationMessage` of the browser; `FormAssociatedDirective` gives no `errors` while `disabled()` either.
- Public signals are positive only (`untouched`, `pristine`, `valid`, `errors`). Touched comes from `focusout` only (Angular's blur); dirty from `input`/`change`, never from comparing values. The form's `reset` makes it untouched and pristine in a task (`setTimeout`), since the form resets its fields after the event, and a reset the user starts runs the microtasks before it. Only the form's own `reset` counts, unless cancelled (`defaultPrevented`). `onDestroy` removes the custom errors it gave, and the custom states (`ComponentFieldTarget.destroy` writes `touched` and `dirty` off), so a directive applied again starts without them.
