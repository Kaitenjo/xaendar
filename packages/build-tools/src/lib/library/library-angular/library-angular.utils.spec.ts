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
  className: 'Card',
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
  className: 'Field',
  type: '_Element',
  doc: '',
  inputs: [VALUE, { name: 'disabled', doc: '', required: false, boolean: true }],
  events: [],
  form: VALUE,
  formEmpty: '\'\''
};

/**
 * An element without inputs nor events.
 */
const DIVIDER: ElementWrapper = { name: 'UiDivider', selector: 'ui-divider', module: 'divider', className: 'Divider', type: '_Element', doc: '', inputs: [], events: [] };

describe('createAngularDirective()', () => {
  it('writes the directive assigning the inputs, its events read from the element and left out of its outputs', () => {
    const { js } = createAngularDirective(CARD);

    expect(js).toContain('import * as i0 from \'@angular/core\';\nimport \'#xaendar-elements/ui-card\';\nimport { discard, start } from \'../lifecycle.js\';\nimport { outputOf } from \'./runtime.js\';\n');
    expect(js).toContain('  set heading(value) {\n    this.nativeElement.heading = value;\n  }');
    expect(js).toContain('  set closable(value) {\n    this.nativeElement.closable = value === \'\' || value;\n  }');
    expect(js).toContain('  set "aria-label"(value) {\n    this.nativeElement["aria-label"] = value;\n  }');
    expect(js).toContain('  get closed() {\n    return outputOf(this.nativeElement, "closed");\n  }');
    expect(js).toContain('selector: "ui-card", inputs: { heading: "heading", closable: "closable", "aria-label": "aria-label" }, host: { attributes: { "data-xd-wrapped": "" } }, ngImport: i0 });');
    expect(js).not.toContain('@angular/forms');
    expect(js).not.toContain('constructor');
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
    expect(js).toContain('    onChange(this.nativeElement, "textChange", value => {\n      this._changed?.(value);\n      this.valueChange.emit(value);\n    });');
    expect(js).toContain('  writeValue(value) {\n    this._filled ||= value != null;\n    this.nativeElement.value = value ?? \'\';\n  }');
    expect(js).toContain('  setDisabledState(disabled) {');
    expect(js).toContain('outputs: { valueChange: "valueChange" }, host: { attributes: { "data-xd-wrapped": "" } }, providers: [{ provide: i1.NG_VALUE_ACCESSOR, useExisting: i0.forwardRef(() => UiField), multi: true }]');
    expect(dts).toContain('export declare class UiField implements i1.ControlValueAccessor {');
    // A form gives the value: the template needs no input
    expect(dts).toContain('{ "value": { "alias": "value"; "required": false; };');
    expect(dts).toContain('  setDisabledState(disabled: boolean): void;');
  });

  it('writes the value of a form as it is without an initial value to write in place of null, and no state of a field that cannot be disabled', () => {
    const wrapper: ElementWrapper = { ...FIELD, inputs: [VALUE, { ...VALUE, name: 'open', change: 'openChange' }], formEmpty: undefined };
    const { js, dts } = createAngularDirective(wrapper);

    expect(js).toContain('    this.nativeElement.value = value;\n');
    expect(js).toContain('    onChange(this.nativeElement, "openChange", value => this.openChange.emit(value));');
    expect(js).not.toContain('setDisabledState');
    expect(dts).not.toContain('setDisabledState');
  });

  it('takes the attributes of a field of a form as inputs, the one disabling it for the forms too', () => {
    const { js, dts } = createAngularDirective({ ...FIELD, inputs: [VALUE], formAttributes: ['disabled', 'name'] });

    expect(js).toContain('import { onChange, setAttribute } from \'./runtime.js\';');
    expect(js).toContain('  set disabled(value) {\n    setAttribute(this.nativeElement, \'disabled\', value);\n  }');
    expect(js).toContain('  setDisabledState(disabled) {\n    this.disabled = disabled;\n  }');
    expect(js).toContain('inputs: { value: "value", disabled: "disabled", name: "name" }');
    expect(dts).toContain('  set disabled(value: boolean | \'\' | null | undefined);');
    expect(dts).toContain('  set name(value: string | null | undefined);');
    expect(dts).toContain('  setDisabledState(disabled: boolean): void;');
    expect(dts).toContain('"disabled": { "alias": "disabled"; "required": false; }; "name": { "alias": "name"; "required": false; }; }');
  });

  it('writes, and removes, an attribute of a field', async () => {
    const { setAttribute } = await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(ANGULAR_RUNTIME.js)}`) as { setAttribute(element: object, name: string, value: unknown): void };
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
