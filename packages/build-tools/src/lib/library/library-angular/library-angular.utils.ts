import { toModelChangeEvent, WRAPPED_ATTRIBUTE } from '@xaendar/internals';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import type { FormAttribute } from '../../types/form-attribute.type';
import type { GeneratedModule } from '../../types/generated-module.type';
import { toAccess, toKey, writeDoc } from '../library-wrapper-code/library-wrapper-code.utils';

/**
 * The version of Angular whose format of the libraries the directives are written in: the first one they support.
 */
const ANGULAR_VERSION = '18.0.0';

/**
 * The code the Angular directives of the elements share.
 */
export const ANGULAR_RUNTIME: GeneratedModule = {
  js: `/**
 * Gives the output of an event of an element: what subscribes to it listens to the event.
 */
export function outputOf(element, name) {
  return {
    subscribe(callback) {
      element.addEventListener(name, callback);
      return { unsubscribe: () => element.removeEventListener(name, callback) };
    }
  };
}

/**
 * Writes an attribute the browser reads on a field of a form, for an element without an input of that name.
 */
export function setAttribute(element, name, value) {
  value == null || value === false ? element.removeAttribute(name) : element.setAttribute(name, value === true ? '' : value);
}

/**
 * Calls a function with each value a model of an element changes to, by the event of the model. Angular listens to the
 * event of the element beside the output of the directive named like it, which would call a template twice: the
 * listeners it adds while it creates the element are left out, until the directive deletes this \`addEventListener\`.
 * One another directive of the element adds by hand as it is created is left out too: a host listener of it is called.
 * The event itself is left alone: the component, and what holds the element, listen to it.
 */
export function onChanges(element, callbacks) {
  const addEventListener = element.addEventListener;
  for (const name in callbacks) {
    // Not the one of a nested element, which bubbles when its model says so
    element.addEventListener(name, event => event.target === element && callbacks[name](event.detail));
  }

  element.addEventListener = (name, ...rest) => Object.hasOwn(callbacks, name) || addEventListener.call(element, name, ...rest);
}
`,
  dts: `import type { OutputRef } from '@angular/core';

export declare function outputOf<Value>(element: HTMLElement, name: string): OutputRef<Value>;
export declare function onChanges(element: HTMLElement, callbacks: Readonly<Record<string, (value: never) => void>>): void;
export declare function setAttribute(element: HTMLElement, name: string, value: string | boolean | null | undefined): void;
`
};

/**
 * What Angular calls the attributes of a field of a form with, and what they are for.
 */
const FORM_ATTRIBUTES: Readonly<Record<FormAttribute, { readonly type: string, readonly doc: string }>> = {
  disabled: { type: 'boolean | \'\' | null | undefined', doc: 'Whether the field refuses the user and stays out of the form.' },
  name: { type: 'string | null | undefined', doc: 'The name the form sends the value of the field with.' },
  form: { type: 'string | null | undefined', doc: 'The id of the form the field takes part in, the one around it when it is not given.' }
};

/**
 * Writes the Angular directive of an element, matching its tag: its inputs assign the properties of the element, a
 * model is an input and an output, so that a template binds both with `[(value)]`, and the model `value`, or `checked`,
 * is the value of the element for the forms of Angular (`ngModel`, `formControl`), which also disable it and, when they
 * clear it (`null`), give it back the value it started with, unless its type has a `null`. A field of a form without
 * an input `disabled`, `name` or `form` takes them as inputs writing its attributes. The children of the tag stay the
 * ones of the element, in its slots.
 *
 * Angular inserts an element before it writes its inputs: an attribute of the directive, set before the insertion, makes
 * the element wait for its first render until the directive starts it, with its inputs written. A form gives its value
 * later than an input, and `ngModel` later still, in a microtask after the `null` it writes first: an element with a
 * model of the forms starts once their directives are ready, or after that microtask when one of them has given it no
 * value yet. Angular tells the directive when the element is gone for good, which the element alone cannot tell from
 * being moved: it is destroyed then.
 *
 * N.B. Deliberate: the directive is written in the format Angular publishes its libraries in (the partial declarations
 * of `ɵɵngDeclareDirective`), which the compiler of every later version links, so that the build of a library needs
 * neither Angular nor its compiler. The events that are not of a model are outputs in the types only: Angular already
 * listens to the event of the element, and an output of the same name would call the template twice.
 *
 * @param wrapper - The element.
 * @returns The module of the directive.
 */
export function createAngularDirective(wrapper: ElementWrapper): GeneratedModule {
  return { js: writeDirective(wrapper), dts: writeDeclarations(wrapper) };
}

/**
 * Writes the code of the directive of an element.
 *
 * @param wrapper - The element.
 * @returns The JavaScript.
 */
function writeDirective({ selector, name, inputs, events, form, formInitial, formAttributes = [] }: ElementWrapper): string {
  const models = inputs.filter(({ change }) => change !== undefined);
  const runtime = [...(models.length ? ['onChanges'] : []), ...(events.length ? ['outputOf'] : []), ...(formAttributes.length ? ['setAttribute'] : [])];
  const inputNames = [...inputs.map(input => input.name), ...formAttributes];
  const lines = [
    'import * as i0 from \'@angular/core\';',
    ...(form ? ['import * as i1 from \'@angular/forms\';'] : []),
    `import '#xaendar-elements/${selector}';`,
    'import { discard, start } from \'../lifecycle.js\';',
    ...(runtime.length ? [`import { ${runtime.join(', ')} } from './runtime.js';`] : []),
    '',
    `export class ${name} {`,
    '  nativeElement = i0.inject(i0.ElementRef).nativeElement;',
    ...(form ? ['  _injector = i0.inject(i0.Injector);'] : []),
    ...(form && formInitial ? ['  // The value its model starts with, read before anything writes it', `  _initial = this.nativeElement.${form.name}?.();`] : [])
  ];
  for (const model of models) {
    lines.push(`  ${toKey(toModelChangeEvent(model.name))} = new i0.EventEmitter();`);
  }

  const ariaInputs = inputs.filter(input => input.name.startsWith('aria-'));
  if (models.length || ariaInputs.length) {
    lines.push('', '  constructor() {');
  }

  if (ariaInputs.length) {
    lines.push('    // Angular leaves on the element the static attribute it gives an input: a screen reader would read it there too');
    lines.push(...ariaInputs.map(input => `    this.nativeElement.removeAttribute('${input.name}');`));
  }

  if (models.length) {
    lines.push('    onChanges(this.nativeElement, {');
    for (const model of models) {
      const output = `this${toAccess(toModelChangeEvent(model.name))}`;
      lines.push(`      ${toKey(model.change!)}: value => ${model === form ? `{\n        this._changed?.(value);\n        ${output}.emit(value);\n      }` : `${output}.emit(value)`}${model === models.at(-1) ? '' : ','}`);
    }

    lines.push('    });');
    if (form) {
      // Added once: a form directive registers a callback again for each control it is given
      lines.push('    this.nativeElement.addEventListener(\'focusout\', () => this._touched?.());');
    }
  }

  if (models.length || ariaInputs.length) {
    lines.push('  }');
  }

  for (const input of inputs) {
    lines.push('', `  set ${toKey(input.name)}(value) {`, `    this.nativeElement${toAccess(input.name)} = ${input.boolean ? 'value === \'\' || value' : 'value'};`, '  }');
  }

  for (const attribute of formAttributes) {
    lines.push('', `  set ${attribute}(value) {`, `    setAttribute(this.nativeElement, '${attribute}', value);`, '  }');
  }

  for (const event of events) {
    lines.push('', `  get ${toKey(event.name)}() {`, `    return outputOf(this.nativeElement, ${JSON.stringify(event.name)});`, '  }');
  }

  // Angular has added the listeners of the template: the component adds its own as it starts
  const listen = models.length ? ['    delete this.nativeElement.addEventListener;'] : [];
  if (form) {
    const write = formInitial
      ? [
        '    // An element whose class is not loaded yet starts with that value by itself',
        `    if (value != null || '${form.name}' in this.nativeElement) {`, `      this.nativeElement.${form.name} = value ?? this._initial;`, '    }'
      ]
      : [`    this.nativeElement.${form.name} = value;`];
    lines.push(
      '', '  ngAfterContentInit() {', ...listen,
      '    // Read now: a directive of the forms needs this one to be created',
      '    if (this._filled || !this._injector.get(i1.NgControl, null, { self: true, optional: true })) {', '      start(this.nativeElement);',
      '    } else {', '      Promise.resolve().then(() => start(this.nativeElement));', '    }', '  }',
      '', '  writeValue(value) {', '    this._filled ||= value != null;', ...write, '  }',
      '', '  registerOnChange(callback) {', '    this._changed = callback;', '  }',
      '', '  registerOnTouched(callback) {', '    this._touched = callback;', '  }'
    );
    if (inputNames.includes('disabled')) {
      lines.push('', '  setDisabledState(disabled) {', '    this.disabled = disabled;', '  }');
    }
  } else {
    lines.push('', '  ngOnInit() {', ...listen, '    start(this.nativeElement);', '  }');
  }

  lines.push('', '  ngOnDestroy() {', '    discard(this.nativeElement);', '  }');

  const metadata = [
    'minVersion: "14.0.0"',
    `version: "${ANGULAR_VERSION}"`,
    `type: ${name}`,
    'isStandalone: true',
    `selector: ${JSON.stringify(selector)}`,
    ...(inputNames.length ? [`inputs: { ${inputNames.map(input => `${toKey(input)}: ${JSON.stringify(input)}`).join(', ')} }`] : []),
    ...(models.length ? [`outputs: { ${models.map(model => toModelChangeEvent(model.name)).map(output => `${toKey(output)}: ${JSON.stringify(output)}`).join(', ')} }`] : []),
    `host: { attributes: { ${JSON.stringify(WRAPPED_ATTRIBUTE)}: "" } }`,
    ...(form ? [`providers: [{ provide: i1.NG_VALUE_ACCESSOR, useExisting: i0.forwardRef(() => ${name}), multi: true }]`] : []),
    'ngImport: i0'
  ];
  lines.push(
    '',
    `  static ɵfac = i0.ɵɵngDeclareFactory({ minVersion: "12.0.0", version: "${ANGULAR_VERSION}", ngImport: i0, type: ${name}, deps: [], target: i0.ɵɵFactoryTarget.Directive });`,
    `  static ɵdir = i0.ɵɵngDeclareDirective({ ${metadata.join(', ')} });`,
    '}',
    ''
  );
  return lines.join('\n');
}

/**
 * Writes the declarations of the directive of an element, which the compiler of Angular checks the templates with.
 *
 * @param wrapper - The element.
 * @returns The declarations.
 */
function writeDeclarations({ selector, exportName, module, type, name, doc, inputs, events, form, formAttributes = [] }: ElementWrapper): string {
  const models = inputs.filter(({ change }) => change !== undefined);
  const valueOf = (input: string) => `types.InputValue<${type}, ${JSON.stringify(input)}>`;
  const lines = [
    'import type * as i0 from \'@angular/core\';',
    ...(form ? ['import type * as i1 from \'@angular/forms\';'] : []),
    `import type { ${exportName} as _Element } from '../../${module}.js';`,
    'import type * as types from \'../types.js\';',
    '',
    `${writeDoc(doc)}export declare class ${name}${form ? ' implements i1.ControlValueAccessor' : ''} {`,
    '  /**\n   * The element.\n   */',
    `  readonly nativeElement: ${type};`
  ];
  for (const input of inputs) {
    lines.push(`${writeDoc(input.doc, '  ')}  set ${toKey(input.name)}(value: ${valueOf(input.name)}${input.boolean ? ' | \'\'' : ''});`);
  }

  for (const attribute of formAttributes) {
    lines.push(`${writeDoc(FORM_ATTRIBUTES[attribute].doc, '  ')}  set ${attribute}(value: ${FORM_ATTRIBUTES[attribute].type});`);
  }

  for (const model of models) {
    lines.push(`  readonly ${toKey(toModelChangeEvent(model.name))}: i0.EventEmitter<${valueOf(model.name)}>;`);
  }

  for (const event of events) {
    lines.push(`${writeDoc(event.doc, '  ')}  get ${toKey(event.name)}(): i0.OutputRef<types.EventOf<${type}, ${JSON.stringify(event.name)}>>;`);
  }

  if (form) {
    lines.push(`  writeValue(value: ${valueOf(form.name)}): void;`, `  registerOnChange(callback: (value: ${valueOf(form.name)}) => void): void;`, '  registerOnTouched(callback: () => void): void;');
    if (formAttributes.includes('disabled') || inputs.some(input => input.name === 'disabled')) {
      lines.push('  setDisabledState(disabled: boolean): void;');
    }
  }

  lines.push(`  ${form ? 'ngAfterContentInit' : 'ngOnInit'}(): void;`, '  ngOnDestroy(): void;');

  const inputMap = [...inputs.map(input => ({ name: input.name, required: input.required && input !== form })), ...formAttributes.map(name => ({ name, required: false }))]
    .map(input => `${JSON.stringify(input.name)}: { "alias": ${JSON.stringify(input.name)}; "required": ${input.required}; };`).join(' ');
  const outputMap = [...models.map(model => toModelChangeEvent(model.name)), ...events.map(event => event.name)].map(output => `${JSON.stringify(output)}: ${JSON.stringify(output)};`).join(' ');
  lines.push(
    `  static ɵfac: i0.ɵɵFactoryDeclaration<${name}, never>;`,
    `  static ɵdir: i0.ɵɵDirectiveDeclaration<${name}, ${JSON.stringify(selector)}, never, { ${inputMap} }, { ${outputMap} }, never, never, true, never>;`,
    '}',
    ''
  );
  return lines.join('\n');
}
