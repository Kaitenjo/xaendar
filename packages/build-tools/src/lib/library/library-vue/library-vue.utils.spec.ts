import { transform } from 'esbuild';
import { describe, expect, it } from 'vitest';
import type { ElementWrapperInput } from '../../types/element-wrapper-input.type';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import { createVueComponent, VUE_RUNTIME } from './library-vue.utils';

/**
 * An element with an input of each kind and an event.
 */
const CARD: ElementWrapper = {
  name: 'UiCard',
  selector: 'ui-card',
  module: 'card/card',
  exportName: 'Card',
  type: '_Element',
  doc: 'A card.',
  inputs: [
    { name: 'heading', doc: 'The title.', required: true, boolean: false },
    { name: 'closable', doc: '', required: false, boolean: true },
    { name: 'open', doc: '', required: true, boolean: true },
    { name: 'aria-label', doc: '', required: false, boolean: false }
  ],
  events: [{ name: 'closed', doc: 'The card was closed.' }]
};

/**
 * The model of the fields.
 */
const VALUE: ElementWrapperInput = { name: 'value', doc: '', required: true, boolean: false, change: 'textChange' };

/**
 * An element with a model `v-model` binds.
 */
const FIELD: ElementWrapper = { name: 'UiField', selector: 'ui-field', module: 'field/field', exportName: 'Field', type: '_Element', doc: '', inputs: [VALUE], events: [], form: VALUE };

/**
 * An element without inputs nor events.
 */
const DIVIDER: ElementWrapper = { name: 'UiDivider', selector: 'ui-divider', module: 'divider', exportName: 'Divider', type: '_Element', doc: '', inputs: [], events: [] };

describe('createVueComponent()', () => {
  it('writes the component with the props of the inputs, the booleans among them true when named without a value', () => {
    const { js } = createVueComponent(CARD);

    expect(js).toContain('import \'#xaendar-elements/ui-card\';\nimport { wrapElement } from \'./runtime.js\';\n');
    expect(VUE_RUNTIME.js).toContain('return value === \'\' && inputs[input]?.bare ? true : value;');
    expect(js).toContain('export const UiCard = /* @__PURE__ */ wrapElement(\'UiCard\', \'ui-card\', { heading: { required: true }, closable: { bare: true }, open: { bare: true, required: true }, "aria-label": null }, {}, ["closed"]);');
  });

  it('types the props and the events of the component', () => {
    const { dts } = createVueComponent(CARD);

    expect(dts).toContain('import type { Card as _Element } from \'../../card/card.js\';');
    expect(dts).toContain('/**\n * A card.\n */\nexport declare const UiCard: ElementComponent<_Element, {');
    expect(dts).toContain('  heading: types.InputValue<_Element, "heading">;');
    expect(dts).toContain('  closable?: types.InputValue<_Element, "closable">;');
    expect(dts).toContain('  "aria-label"?: types.InputValue<_Element, "aria-label">;');
    expect(dts).toContain('  onClosed?: (event: types.EventOf<_Element, "closed">) => void;');
    expect(dts).not.toContain('modelValue');
  });

  it('binds a model with v-model, alone for the one of the forms', () => {
    const { js, dts } = createVueComponent(FIELD);

    // Neither the prop nor modelValue alone can be required
    expect(js).toContain('wrapElement(\'UiField\', \'ui-field\', { value: null }, { value: "textChange" }, [], "value");');
    expect(dts).toContain('  value?: types.InputValue<_Element, "value">;\n  "onUpdate:value"?: (value: types.InputValue<_Element, "value">) => void;\n  onTextChange?: (event: CustomEvent<types.InputValue<_Element, "value">>) => void;');
    expect(dts).toContain('  modelValue?: types.InputValue<_Element, "value">;\n  "onUpdate:modelValue"?: (value: types.InputValue<_Element, "value">) => void;');
  });

  it('names a prop and a listener holding a hyphen as the types of the templates of Vue read them', () => {
    const hint: ElementWrapperInput = { name: 'hint-text', doc: '', required: true, boolean: false, change: 'hint-textChange' };
    const { js, dts } = createVueComponent({ ...CARD, inputs: [hint], events: [{ name: 'hint-shown', doc: '' }] });

    expect(js).toContain('{ "hint-text": { required: true } }, { "hint-text": "hint-textChange" }, ["hint-shown"]');
    expect(dts).toContain([
      '  hintText: types.InputValue<_Element, "hint-text">;',
      '  "onUpdate:hintText"?: (value: types.InputValue<_Element, "hint-text">) => void;',
      '  onHintTextChange?: (event: CustomEvent<types.InputValue<_Element, "hint-text">>) => void;',
      '  hintTextModifiers?: ModelModifiers;',
      '  onHintShown?: (event: types.EventOf<_Element, "hint-shown">) => void;'
    ].join('\n'));
  });

  it('takes the modifiers of v-model as props, which Vue would else write as attributes of the element', () => {
    const { dts } = createVueComponent(FIELD);

    expect(VUE_RUNTIME.js).toContain('const props = form ? { modelModifiers: null } : {};');
    expect(VUE_RUNTIME.js).toContain('props[`${input}Modifiers`] = null;');
    expect(VUE_RUNTIME.dts).toContain('export type ModelModifiers = { trim?: true; number?: true; lazy?: true };');
    expect(dts).toContain('import type { ElementComponent, ModelModifiers } from \'./runtime.js\';');
    expect(dts).toContain('  valueModifiers?: ModelModifiers;\n');
    expect(dts).toContain('  modelModifiers?: ModelModifiers;\n');
    expect(createVueComponent(CARD).dts).toContain('import type { ElementComponent } from \'./runtime.js\';');
  });

  it('writes the component of an element without inputs nor events', () => {
    const { js, dts } = createVueComponent(DIVIDER);

    expect(js).toContain('wrapElement(\'UiDivider\', \'ui-divider\', {}, {}, []);');
    expect(dts).toContain('export declare const UiDivider: ElementComponent<_Element, {}>;');
  });

  it('makes the element of a page written by a server wait until the component is mounted', () => {
    expect(VUE_RUNTIME.js).toContain('return h(tag, { \'data-xd-wrapped\': \'\', ...(disables && props.disabled && { disabled: \'\' }) }, slots.default?.());');
    expect(VUE_RUNTIME.js).toContain('onMounted(() => start(element = proxy.$el));');
  });

  it('disables a field of a form by its attribute, only while the prop is true', () => {
    const { js, dts } = createVueComponent({ ...FIELD, formAttributes: ['disabled', 'name', 'form'] });

    expect(js).toContain('{ value: "textChange" }, [], "value", true);');
    expect(createVueComponent({ ...DIVIDER, formAttributes: ['disabled'] }).js).toContain('{}, {}, [], undefined, true);');
    expect(createVueComponent({ ...DIVIDER, formAttributes: ['name'] }).js).toContain('{}, {}, []);');
    expect(dts).toContain('  disabled?: boolean;\n  name?: string;\n  form?: string;\n');
    expect(VUE_RUNTIME.js).toContain('data[\'^disabled\'] = props.disabled ? \'\' : null;');
  });

  it('gives the element a copy of a reactive array, a new one when it changes in place', () => {
    expect(VUE_RUNTIME.js).toContain('return isReactiveArray(value) ? [...value] : value;');
    expect(VUE_RUNTIME.js).toContain('data[`.${input}`] = isReactiveArray(value) ? copy(input) : value;');
  });

  it('creates the copies in the scope of the component, which stops them with it', () => {
    expect(VUE_RUNTIME.js).toContain('const scope = getCurrentScope();');
    expect(VUE_RUNTIME.js).toContain('copies[input] ??= scope.run(() => computed(');
  });

  it('destroys the element with the component', () => {
    expect(VUE_RUNTIME.js).toContain('onUnmounted(() => element && discard(element));');
  });

  it.each([CARD, FIELD, DIVIDER])('writes modules without syntax errors for $selector', async wrapper => {
    const { js, dts } = createVueComponent(wrapper);

    await expect(transform(js, { loader: 'js' })).resolves.toMatchObject({ warnings: [] });
    await expect(transform(dts, { loader: 'ts' })).resolves.toMatchObject({ warnings: [] });
    await expect(transform(VUE_RUNTIME.js, { loader: 'js' })).resolves.toMatchObject({ warnings: [] });
  });
});
