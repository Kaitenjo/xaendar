import { WRAPPED_ATTRIBUTE } from '@xaendar/internals';
import type { ElementWrapper } from '../../types/element-wrapper.type';
import type { GeneratedModule } from '../../types/generated-module.type';
import { toKey, toVueName, writeDoc } from '../library-wrapper-code/library-wrapper-code.utils';

/**
 * The code the Vue components of the elements share.
 */
export const VUE_RUNTIME: GeneratedModule = {
  js: `import { camelize, computed, defineComponent, getCurrentInstance, getCurrentScope, h, isReactive, onMounted, onUnmounted } from 'vue';
import { discard, start } from '../lifecycle.js';

/**
 * Tells whether a value is an array Vue follows, which the application changes in place (\`push\`, \`sort\`).
 */
const isReactiveArray = value => Array.isArray(value) && isReactive(value);

/**
 * Makes the Vue component rendering an element: its props are assigned to the properties of the element, a model updates
 * the \`v-model\` binding it (\`v-model\` alone for the one of the forms), and its content is the one of the element, whose
 * slots take the children by their \`slot\` attribute. In a page written by a server the browser has the element before
 * Vue assigns its props: an attribute the server writes makes it wait until the component is mounted. The element is
 * destroyed with the component. A field of a form without an input \`disabled\` takes the attribute only while it is true:
 * any value of it, \`false\` included, disables the element. An input compares its values by identity, so an array changed
 * in place reaches the element as a copy, a new one each time the array changes. An input taking a boolean, alone or in a
 * union, is \`true\` when the tag names it without a value (\`<UiCard closable>\`), which Vue gives as an empty text.
 */
export function wrapElement(name, tag, inputs, models, events, form, disables) {
  // The modifiers of \`v-model\`, which Vue applies as the component emits: a prop not declared is an attribute of the element
  const props = form ? { modelModifiers: null } : {};
  for (const input in models) {
    props[\`\${input}Modifiers\`] = null;
  }

  Object.assign(props, inputs);
  if (disables) {
    props.disabled = { type: Boolean, default: undefined };
  }

  const emits = [...events];
  for (const input in models) {
    emits.push(models[input], \`update:\${input}\`);
  }

  if (form) {
    props.modelValue = inputs[form];
    emits.push('update:modelValue');
  }

  return defineComponent({
    name,
    props,
    emits,
    setup(props, { emit, slots }) {
      // The inputs given so far: one never given keeps its initial value, one no longer given becomes undefined
      const given = new Set();
      const listeners = {};
      for (const event of events) {
        listeners[\`on:\${event}\`] = detail => emit(event, detail);
      }

      for (const input in models) {
        listeners[\`on:\${models[input]}\`] = event => {
          // Not the one of a nested element, which bubbles when its model says so
          if (event.target === event.currentTarget) {
            emit(\`update:\${input}\`, event.detail);
            input === form && emit('update:modelValue', event.detail);
          }

          emit(models[input], event);
        };
      }

      const read = input => {
        const prop = props[camelize(input)];
        const value = input === form && prop === undefined ? props.modelValue : prop;
        return value === '' && inputs[input]?.bare ? true : value;
      };
      // The copies of the arrays, by input, created only for the inputs given one, in the scope of the component, which
      // stops them with it: a render has no scope, and in Vue 3.4 the array would keep them, and the element
      const copies = {};
      const scope = getCurrentScope();
      const copy = input => (copies[input] ??= scope.run(() => computed(() => {
        const value = read(input);
        // Not \`slice\`, for which Vue follows every index
        return isReactiveArray(value) ? [...value] : value;
      }))).value;
      const { proxy } = getCurrentInstance();
      let element;
      onMounted(() => start(element = proxy.$el));
      // Unmounted before it was mounted, in a Suspense given up, it has none
      onUnmounted(() => element && discard(element));
      return () => {
        if (typeof customElements === 'undefined') {
          // The HTML of a server holds no property: Vue 3.4 would write each one as an attribute
          return h(tag, { '${WRAPPED_ATTRIBUTE}': '', ...(disables && props.disabled && { disabled: '' }) }, slots.default?.());
        }

        const data = { ...listeners };
        if (disables) {
          // The attribute, whatever the element has under that name
          data['^disabled'] = props.disabled ? '' : null;
        }

        for (const input in inputs) {
          const value = read(input);
          if (value !== undefined || given.has(input)) {
            given.add(input);
            // A dot before the name writes the property, also before the element is defined
            data[\`.\${input}\`] = isReactiveArray(value) ? copy(input) : value;
          }
        }

        return h(tag, data, slots.default?.());
      };
    }
  });
}
`,
  dts: `import type { ComponentPublicInstance, HTMLAttributes, PublicProps } from 'vue';

/**
 * The modifiers of \`v-model\` on a model of an element (\`v-model.trim\`): \`lazy\`, which Vue takes on a component too, changes
 * nothing there.
 */
export type ModelModifiers = { trim?: true; number?: true; lazy?: true };

/**
 * The Vue component rendering an element: \`$el\` is the element.
 */
export type ElementComponent<Element, Props> = new (...args: any[]) => Omit<ComponentPublicInstance, '$el' | '$props' | '$slots'> & {
  $el: Element;
  $props: Omit<HTMLAttributes, keyof Props> & PublicProps & Props;
  $slots: { default?: () => any };
};

declare module 'vue' {
  interface HTMLAttributes {
    /**
     * The slot of the element the child goes to.
     */
    slot?: string;
  }
}
`
};

/**
 * Writes the Vue component rendering an element, for the applications that would else tell the compiler of Vue the tags
 * of the library (`isCustomElement`) and have no `v-model` on them.
 *
 * @param wrapper - The element.
 * @returns The module of the component.
 */
export function createVueComponent(wrapper: ElementWrapper): GeneratedModule {
  return { js: writeComponent(wrapper), dts: writeDeclarations(wrapper) };
}

/**
 * Writes the code of the component of an element.
 *
 * @param wrapper - The element.
 * @returns The JavaScript.
 */
function writeComponent({ selector, name, inputs, events, form, formAttributes }: ElementWrapper): string {
  const props = inputs.map(input => `${toKey(input.name)}: ${toProp(input.boolean, input.required && input !== form)}`);
  const models = inputs.filter(({ change }) => change !== undefined).map(input => `${toKey(input.name)}: ${JSON.stringify(input.change)}`);
  const disables = !!formAttributes?.includes('disabled');
  const values = [toObject(props), toObject(models), `[${events.map(event => JSON.stringify(event.name)).join(', ')}]`, ...(form ? [JSON.stringify(form.name)] : disables ? ['undefined'] : []), ...(disables ? ['true'] : [])];
  return [
    `import '#xaendar-elements/${selector}';`,
    'import { wrapElement } from \'./runtime.js\';',
    '',
    `export const ${name} = /* @__PURE__ */ wrapElement('${name}', '${selector}', ${values.join(', ')});`,
    ''
  ].join('\n');
}

/**
 * Writes the options of a prop.
 *
 * N.B. Deliberate: a boolean is no `type: Boolean`, which Vue makes `false` when it is not given, in place of the default of
 * the element, and which refuses the other values of a union: `bare` is an option of `wrapElement`.
 *
 * @param boolean - Whether the tag may name it without a value, for `true`.
 * @param required - Whether it must be given.
 * @returns The options, `null` for a prop of any type.
 */
function toProp(boolean: boolean, required: boolean): string {
  const options = [...(boolean ? ['bare: true'] : []), ...(required ? ['required: true'] : [])];
  return options.length ? toObject(options) : 'null';
}

/**
 * Writes an object literal.
 *
 * @param entries - Its entries.
 * @returns The object.
 */
function toObject(entries: readonly string[]): string {
  return entries.length ? `{ ${entries.join(', ')} }` : '{}';
}

/**
 * Writes the declarations of the component of an element.
 *
 * @param wrapper - The element.
 * @returns The declarations.
 */
function writeDeclarations({ exportName, module, type, name, doc, inputs, events, form, formAttributes = [] }: ElementWrapper): string {
  const lines = new Array<string>();
  for (const input of inputs) {
    const name = toVueName(input.name);
    const value = `types.InputValue<${type}, ${JSON.stringify(input.name)}>`;
    lines.push(`${writeDoc(input.doc, '  ')}  ${toKey(name)}${input.required && input !== form ? '' : '?'}: ${value};`);
    if (input.change !== undefined) {
      lines.push(`  ${JSON.stringify(`onUpdate:${name}`)}?: (value: ${value}) => void;`, `  ${toHandler(input.change)}?: (event: CustomEvent<${value}>) => void;`, `  ${toKey(`${name}Modifiers`)}?: ModelModifiers;`);
    }
  }

  if (form) {
    const value = `types.InputValue<${type}, ${JSON.stringify(form.name)}>`;
    lines.push(`${writeDoc(`The value of \`v-model\`: \`${form.name}\`.`, '  ')}  modelValue?: ${value};`, `  "onUpdate:modelValue"?: (value: ${value}) => void;`, '  modelModifiers?: ModelModifiers;');
  }

  // The name and the form are attributes the component leaves to its element
  for (const attribute of formAttributes) {
    lines.push(`  ${attribute}?: ${attribute === 'disabled' ? 'boolean' : 'string'};`);
  }

  for (const event of events) {
    lines.push(`${writeDoc(event.doc, '  ')}  ${toHandler(event.name)}?: (event: types.EventOf<${type}, ${JSON.stringify(event.name)}>) => void;`);
  }

  return [
    `import type { ${exportName} as _Element } from '../../${module}.js';`,
    'import type * as types from \'../types.js\';',
    `import type { ElementComponent${inputs.some(({ change }) => change !== undefined) ? ', ModelModifiers' : ''} } from './runtime.js';`,
    '',
    `${writeDoc(doc)}export declare const ${name}: ElementComponent<${type}, ${lines.length ? `{\n${lines.join('\n')}\n}` : '{}'}>;`,
    ''
  ].join('\n');
}

/**
 * Writes the prop of Vue listening to an event.
 *
 * @param event - The name of the event.
 * @returns The key (`onClosed` for `closed`).
 */
function toHandler(event: string): string {
  const name = toVueName(event);
  return toKey(`on${name[0].toUpperCase()}${name.slice(1)}`);
}
