import { transform } from 'esbuild';
import { describe, expect, it, vi } from 'vitest';
import type { ElementWrapperInput } from '../../types/element-wrapper-input.type';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import { ANGULAR_RUNTIME, createAngularDirective } from './library-angular.utils';

/**
 * An element with an input of each kind and an event.
 */
const CARD: ElementWrapper = {
  name: 'UiCard',
  selector: 'ui-card',
  module: 'card/card',
  exportName: 'Card',
  type: '_Element<any>',
  doc: 'A card.',
  inputs: [
    { name: 'heading', doc: 'The title.', required: true, boolean: false },
    { name: 'closable', doc: '', required: false, boolean: true },
    { name: 'aria-label', doc: '', required: false, boolean: false }
  ],
  events: [{ name: 'closed', doc: 'The card was closed.' }]
};

/**
 * The model of the fields.
 */
const VALUE: ElementWrapperInput = { name: 'value', doc: '', required: true, boolean: false, change: 'textChange' };

/**
 * An element with a model a form binds.
 */
const FIELD: ElementWrapper = {
  name: 'UiField',
  selector: 'ui-field',
  module: 'field/field',
  exportName: 'Field',
  type: '_Element',
  doc: '',
  inputs: [VALUE, { name: 'disabled', doc: '', required: false, boolean: true }],
  events: [],
  form: VALUE,
  formInitial: true
};

/**
 * An element without inputs nor events.
 */
const DIVIDER: ElementWrapper = { name: 'UiDivider', selector: 'ui-divider', module: 'divider', exportName: 'Divider', type: '_Element', doc: '', inputs: [], events: [] };

/**
 * What the directives import from the code they share.
 */
type AngularRuntime = {
  onChanges(element: object, callbacks: Readonly<Record<string, (value: unknown) => void>>): void;
  setAttribute(element: object, name: string, value: unknown): void;
};

/**
 * Loads the code the directives share.
 *
 * @returns Its functions.
 */
function importRuntime(): Promise<AngularRuntime> {
  return import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(ANGULAR_RUNTIME.js)}`);
}

describe('createAngularDirective()', () => {
  it('writes the directive assigning the inputs, its events read from the element and left out of its outputs', () => {
    const { js } = createAngularDirective(CARD);

    expect(js).toContain('import * as i0 from \'@angular/core\';\nimport \'#xaendar-elements/ui-card\';\nimport { discard, start } from \'../lifecycle.js\';\nimport { outputOf } from \'./runtime.js\';\n');
    expect(js).toContain('  set heading(value) {\n    this.nativeElement.heading = value;\n  }');
    expect(js).toContain('  set closable(value) {\n    this.nativeElement.closable = value === \'\' || value;\n  }');
    expect(js).toContain('  constructor() {\n    // Angular leaves on the element the static attribute it gives an input: a screen reader would read it there too\n    this.nativeElement.removeAttribute(\'aria-label\');\n  }');
    expect(js).toContain('  set "aria-label"(value) {\n    this.nativeElement["aria-label"] = value;\n  }');
    expect(js).toContain('  get closed() {\n    return outputOf(this.nativeElement, "closed");\n  }');
    expect(js).toContain('selector: "ui-card", inputs: { heading: "heading", closable: "closable", "aria-label": "aria-label" }, host: { attributes: { "data-xd-wrapped": "" } }, ngImport: i0 });');
    expect(js).not.toContain('@angular/forms');
    expect(js).not.toContain('onChanges');
  });

  it('types the directive for the compiler of Angular, its required inputs and its outputs', () => {
    const { dts } = createAngularDirective(CARD);

    expect(dts).toContain('import type { Card as _Element } from \'../../card/card.js\';');
    expect(dts).toContain('/**\n * A card.\n */\nexport declare class UiCard {');
    expect(dts).toContain('  /**\n   * The title.\n   */\n  set heading(value: types.InputValue<_Element<any>, "heading">);');
    expect(dts).toContain('  set closable(value: types.InputValue<_Element<any>, "closable"> | \'\');');
    expect(dts).toContain('  get closed(): i0.OutputRef<types.EventOf<_Element<any>, "closed">>;');
    expect(dts).toContain('i0.ɵɵDirectiveDeclaration<UiCard, "ui-card", never, { "heading": { "alias": "heading"; "required": true; }; "closable": { "alias": "closable"; "required": false; }; "aria-label": { "alias": "aria-label"; "required": false; }; }, { "closed": "closed"; }, never, never, true, never>;');
    expect(dts).not.toContain('@angular/forms');
  });

  it('gives a model an output named after its property, and makes the one of the forms their value', () => {
    const { js, dts } = createAngularDirective(FIELD);

    expect(js).toContain('  valueChange = new i0.EventEmitter();');
    expect(js).toContain('    onChanges(this.nativeElement, {\n      textChange: value => {\n        this._changed?.(value);\n        this.valueChange.emit(value);\n      }\n    });');
    // One listener, calling the callback of the last control the field was given
    expect(js).toContain('    });\n    this.nativeElement.addEventListener(\'focusout\', () => this._touched?.());\n  }');
    expect(js).toContain('  registerOnTouched(callback) {\n    this._touched = callback;\n  }');
    expect(js).toContain('  writeValue(value) {\n    this._filled ||= value != null;\n    // An element whose class is not loaded yet starts with that value by itself\n    if (value != null || \'value\' in this.nativeElement) {\n      this.nativeElement.value = value ?? this._initial;\n    }\n  }');
    expect(js).toContain('  _initial = this.nativeElement.value?.();\n  valueChange =');
    expect(js).toContain('  setDisabledState(disabled) {');
    expect(js).toContain('outputs: { valueChange: "valueChange" }, host: { attributes: { "data-xd-wrapped": "" } }, providers: [{ provide: i1.NG_VALUE_ACCESSOR, useExisting: i0.forwardRef(() => UiField), multi: true }]');
    expect(dts).toContain('export declare class UiField implements i1.ControlValueAccessor {');
    // A form gives the value: the template needs no input
    expect(dts).toContain('{ "value": { "alias": "value"; "required": false; };');
    expect(dts).toContain('  setDisabledState(disabled: boolean): void;');
  });

  it('writes the value of a form as it is when its type takes null, and no state of a field that cannot be disabled', () => {
    const wrapper: ElementWrapper = { ...FIELD, inputs: [VALUE, { ...VALUE, name: 'open', change: 'openChange' }], formInitial: undefined };
    const { js, dts } = createAngularDirective(wrapper);

    expect(js).toContain('  writeValue(value) {\n    this._filled ||= value != null;\n    this.nativeElement.value = value;\n  }');
    expect(js).not.toContain('_initial');
    expect(js).toContain('      },\n      openChange: value => this.openChange.emit(value)\n    });');
    expect(js).not.toContain('setDisabledState');
    expect(dts).not.toContain('setDisabledState');
  });

  it('takes the attributes of a field of a form as inputs, the one disabling it for the forms too', () => {
    const { js, dts } = createAngularDirective({ ...FIELD, inputs: [VALUE], formAttributes: ['disabled', 'name'] });

    expect(js).toContain('import { onChanges, setAttribute } from \'./runtime.js\';');
    expect(js).toContain('  set disabled(value) {\n    setAttribute(this.nativeElement, \'disabled\', value);\n  }');
    expect(js).toContain('  setDisabledState(disabled) {\n    this.disabled = disabled;\n  }');
    expect(js).toContain('inputs: { value: "value", disabled: "disabled", name: "name" }');
    expect(dts).toContain('  set disabled(value: boolean | \'\' | null | undefined);');
    expect(dts).toContain('  set name(value: string | null | undefined);');
    expect(dts).toContain('  setDisabledState(disabled: boolean): void;');
    expect(dts).toContain('"disabled": { "alias": "disabled"; "required": false; }; "name": { "alias": "name"; "required": false; }; }');
  });

  it('gives the values of a model once, its event left to the component and to what holds the element', async () => {
    const { onChanges } = await importRuntime();
    const element = new EventTarget();
    const calls = new Array<string>();
    onChanges(element, { valueChange: value => calls.push(`output ${value}`) });
    // As Angular creating the element, then the component starting
    element.addEventListener('valueChange', () => calls.push('template'));
    element.addEventListener('closed', () => calls.push('closed'));
    delete (element as Partial<EventTarget>).addEventListener;
    element.addEventListener('valueChange', () => calls.push('component'));
    const event = new CustomEvent('valueChange', { detail: 'a' });
    element.dispatchEvent(event);
    element.dispatchEvent(new CustomEvent('closed'));

    expect(calls).toEqual(['output a', 'component', 'closed']);
  });

  it('leaves out the event of a nested element', async () => {
    const { onChanges } = await importRuntime();
    const listeners = new Map<string, (event: object) => void>();
    const callback = vi.fn();
    onChanges({ addEventListener: (name: string, listener: () => void) => listeners.set(name, listener) }, { valueChange: callback });
    listeners.get('valueChange')!({ target: {}, detail: 'a' });

    expect(callback).not.toHaveBeenCalled();
  });

  it('writes, and removes, an attribute of a field', async () => {
    const { setAttribute } = await importRuntime();
    const element = { setAttribute: vi.fn(), removeAttribute: vi.fn() };
    [true, '', 'rating', false, null, undefined].forEach(value => setAttribute(element, 'disabled', value));

    expect(element.setAttribute.mock.calls).toEqual([['disabled', ''], ['disabled', ''], ['disabled', 'rating']]);
    expect(element.removeAttribute).toHaveBeenCalledTimes(3);
  });

  it('starts the element once its inputs are written, one a form gives the value to once the form did', () => {
    const card = createAngularDirective(CARD);
    const field = createAngularDirective(FIELD);

    expect(card.js).toContain('  ngOnInit() {\n    start(this.nativeElement);\n  }');
    expect(card.dts).toContain('  ngOnInit(): void;\n  ngOnDestroy(): void;');
    expect(field.js).not.toContain('ngOnInit');
    expect(field.js).toContain('  ngAfterContentInit() {\n    delete this.nativeElement.addEventListener;\n');
    expect(createAngularDirective({ ...FIELD, form: undefined }).js).toContain('  ngOnInit() {\n    delete this.nativeElement.addEventListener;\n    start(this.nativeElement);\n  }');
    expect(field.js).toContain('    if (this._filled || !this._injector.get(i1.NgControl, null, { self: true, optional: true })) {\n      start(this.nativeElement);\n    } else {\n      Promise.resolve().then(() => start(this.nativeElement));\n    }');
    expect(field.dts).toContain('  ngAfterContentInit(): void;');
  });

  it('destroys the element Angular removes for good', () => {
    expect(createAngularDirective(DIVIDER).js).toContain('  ngOnDestroy() {\n    discard(this.nativeElement);\n  }');
  });

  it('writes the directive of an element without inputs nor events', () => {
    const { js, dts } = createAngularDirective(DIVIDER);

    expect(js).toContain('selector: "ui-divider", host: { attributes: { "data-xd-wrapped": "" } }, ngImport: i0 });');
    expect(js).not.toContain('./runtime.js');
    expect(dts).toContain('i0.ɵɵDirectiveDeclaration<UiDivider, "ui-divider", never, {  }, {  }, never, never, true, never>;');
  });

  it.each([CARD, FIELD, DIVIDER])('writes modules without syntax errors for $selector', async wrapper => {
    const { js, dts } = createAngularDirective(wrapper);

    await expect(transform(js, { loader: 'js' })).resolves.toMatchObject({ warnings: [] });
    await expect(transform(dts, { loader: 'ts' })).resolves.toMatchObject({ warnings: [] });
    await expect(transform(ANGULAR_RUNTIME.js, { loader: 'js' })).resolves.toMatchObject({ warnings: [] });
  });
});
