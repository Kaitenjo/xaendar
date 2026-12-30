import { createComponent, type CustomElement } from '@xaendar/core';
import { computed, signal, type Signal } from '@xaendar/reactivity';
import type { Constructor } from '@xaendar/types';
import { action } from 'storybook/actions';
import { UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import type { Args, RenderContext, StoryContext } from 'storybook/internal/types';
import { addons } from 'storybook/preview-api';
import { isMockFunction } from 'storybook/test';
import descriptions from 'virtual:xaendar-component-descriptions';
import type { XaendarRenderer } from '../types/xaendar-renderer.type';

/**
 * The component a story shows in a canvas.
 */
type Mounted = {
  /**
   * Its class.
   */
  readonly component: Constructor<CustomElement>;
  /**
   * Its element.
   */
  readonly element: CustomElement;
  /**
   * The args its inputs and its listeners read.
   */
  readonly args: Signal<Args>;
  /**
   * The names of the args bound to it.
   */
  readonly bound: ReadonlySet<string>;
  /**
   * Destroys it.
   */
  readonly destroy: () => void;
};

/**
 * The component of each canvas: the page of a story has one, the one of the reference a canvas per story.
 */
const mounted = new WeakMap<Element, Mounted>();

/**
 * The canvas whose story rendered last. The page of the reference renders several together, and the browser does not tell which
 * component an error is of.
 */
let lastRendered: HTMLElement | undefined;

/**
 * Renders the component of a story with its args. While the canvas shows it already, its inputs change in place, as a
 * parent changes them, so that it keeps its state and its focus.
 *
 * @param args - The args of the story.
 * @param context - The story.
 * @returns The element of the component.
 * @throws When the file of stories has no component.
 */
export function render(args: Args, { component, canvasElement, id }: StoryContext<XaendarRenderer>): CustomElement {
  if (!component) {
    throw new Error(`The story ${id} has no component to render: add \`component\` to the default export of its file, or a \`render\` to the story`);
  }

  const current = mounted.get(canvasElement);
  if (current && current.component === component && Object.keys(args).every(name => current.bound.has(name))) {
    current.args.set(args);
    return current.element;
  }

  destroyStory(canvasElement);
  const created = mount(component, args, id);
  mounted.set(canvasElement, created);
  return created.element;
}

/**
 * Puts what a story renders in its canvas. An error of a component as it renders, or as its inputs change, reaches the window
 * and not who put it in the page: Storybook is told of it, and the component is created again the next time the story renders.
 *
 * @param context - The story, and what tells Storybook how it went.
 * @param canvasElement - The canvas.
 * @returns What destroys the component once the story leaves the page.
 */
export async function renderToCanvas({ storyFn, title, name, showMain, showError, showException, forceRemount }: RenderContext<XaendarRenderer>, canvasElement: HTMLElement): Promise<() => void> {
  const destroy = (): void => destroyStory(canvasElement);
  if (forceRemount) {
    destroy();
  }

  lastRendered = canvasElement;
  let failure: Error | undefined;
  const listen = ({ error }: ErrorEvent): void => {
    if (lastRendered === canvasElement) {
      failure ??= error;
    }
  };
  window.addEventListener('error', listen);
  try {
    const node: unknown = storyFn();
    if (!(node instanceof Node)) {
      showError({ title: `The story "${name}" of "${title}" renders no node`, description: 'The `render` of a story, and its decorators, return a node: the element `story()` gives, or one holding it.' });
      return destroy;
    }

    showMain();
    if (canvasElement.firstChild !== node || node instanceof DocumentFragment) {
      canvasElement.replaceChildren(node);
    }

    // The effects of the inputs run in a microtask: a play function finds the component as the args want it
    await new Promise(resolve => setTimeout(resolve));
  } finally {
    window.removeEventListener('error', listen);
  }

  if (failure) {
    destroy();
    showException(failure);
  }

  return destroy;
}

/**
 * Creates the component of a story, its inputs and its listeners following the args.
 *
 * @param component - The class of the component.
 * @param args - The args of the story.
 * @param storyId - The id of the story, whose args the models of the component change.
 * @returns The component.
 * @throws When the args leave out a required input.
 */
function mount(component: Constructor<CustomElement>, args: Args, storyId: string): Mounted {
  const { inputs = [], events = [] } = descriptions[customElements.getName(component)!] ?? {};
  const current = signal(args);
  const properties: Record<string, () => unknown>[] = [];
  const listeners: Record<string, (event: Event) => void> = {};
  const inputNames = new Set(inputs.map(({ name }) => name));
  const eventNames = new Set(events.map(({ name }) => name));
  const required = new Set(inputs.filter(input => input.required).map(({ name }) => name));
  for (const name of required) {
    if (args[name] === undefined) {
      throw new Error(`The story ${storyId} gives no value to "${name}", a required input of ${component.name}: add it to the args of the story, or to the ones of the default export of its file`);
    }
  }

  const dates = new Set(inputs.filter(({ kind }) => kind === 'date').map(({ name }) => name));
  const models = new Map(inputs.map(({ name, model }) => [model, name]));
  const bound = new Set([...inputNames, ...eventNames, ...Object.keys(args)]);
  for (const name of bound) {
    const value = dates.has(name) ? readDate(current, name) : (): unknown => current()[name];
    // A name the sources do not describe: a native event, or what a host directive of a compiled library exposes
    if (!eventNames.has(name) && (inputNames.has(name) || typeof args[name] !== 'function')) {
      // An arg taken away leaves its input to its default value
      properties.push(required.has(name) ? { [name]: value } : { condition: () => value() !== undefined, [name]: value });
      continue;
    }

    const model = models.get(name);
    listeners[name] = event => {
      const listener = current()[name];
      const detail: unknown = event instanceof CustomEvent ? event.detail : event;
      listener?.(event);
      // Storybook logs the calls of a spy (`fn()`) by itself
      if (!isMockFunction(listener)) {
        action(name)(detail);
      }

      // The controls follow a value the component changes
      if (model) {
        addons.getChannel().emit(UPDATE_STORY_ARGS, { storyId, updatedArgs: { [model]: detail } });
      }
    };
  }

  // Storybook puts it in the canvas, within what the decorators of the story render
  const { element, destroy } = createComponent(component, { target: document.createElement('div'), properties, events: [listeners] });
  element.remove();
  return {
    component,
    element,
    args: current,
    bound,
    destroy: () => {
      // `destroy` takes out of the document only what is still where it was created
      element.remove();
      destroy();
    }
  };
}

/**
 * Reads the arg of an input holding a date: the control of Storybook gives the milliseconds of the date chosen in it.
 *
 * @param args - The args of the story.
 * @param name - The name of the arg.
 * @returns What reads the date, the same one until the arg changes.
 */
function readDate(args: Signal<Args>, name: string): () => unknown {
  const arg = computed<unknown>(() => args()[name]);
  return computed<unknown>(() => {
    const value = arg();
    return typeof value === 'number' ? new Date(value) : value;
  });
}

/**
 * Destroys the component of a canvas, if any.
 *
 * @param canvasElement - The canvas.
 */
function destroyStory(canvasElement: HTMLElement): void {
  mounted.get(canvasElement)?.destroy();
  mounted.delete(canvasElement);
}
