// @vitest-environment happy-dom
import { compile, type ContextCache } from '@xaendar/compiler';
import type { ComponentDescription } from '@xaendar/cli/project';
import type { Aliased, InputSignal, ModelSignal, Output } from '@xaendar/core';
import { UPDATE_STORY_ARGS } from 'storybook/internal/core-events';
import type { RenderContext, StoryContext } from 'storybook/internal/types';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { XaendarRenderer } from '../types/xaendar-renderer.type';
import { render, renderToCanvas } from './render.utils';

const { emit, log } = await vi.hoisted(async () => {
  (await import('@xaendar/signals')).loadSignals();
  return { emit: vi.fn(), log: vi.fn() };
});

vi.mock('storybook/preview-api', () => ({ addons: { getChannel: () => ({ emit }) } }));
vi.mock('storybook/actions', () => ({ action: (name: string) => (value: unknown) => log(name, value) }));
vi.mock('storybook/test', () => ({ isMockFunction: vi.isMockFunction }));
vi.mock('virtual:xaendar-component-descriptions', () => ({
  default: {
    'x-story-card': {
      name: 'Card',
      inputs: [
        { name: 'label', kind: 'string', required: true },
        { name: 'max-value', kind: 'number' },
        { name: 'value', kind: 'number', model: 'valueChange' },
        { name: 'format', kind: 'function' },
        { name: 'day', kind: 'date' }
      ],
      events: [{ name: 'valueChange' }, { name: 'closed' }],
      methods: []
    }
  } satisfies Record<string, ComponentDescription>
}));

const core = await import('@xaendar/core');
const { CustomElement, Event: EventDecorator, Model, Property, WebComponent } = core;

/**
 * Compiles the template of a component and gives it to its class, as the build does.
 *
 * @param klass - The class.
 * @param template - The template.
 */
async function renderWith(klass: unknown, template: string): Promise<void> {
  const code = await compile(template, { signals: ['label', 'max', 'value', 'format'], cache: {} as ContextCache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  core._defineRender(klass as never, new Function(...Object.keys(core), body)(...Object.values(core)));
}

/**
 * A component with something of everything.
 */
@WebComponent({ selector: 'x-story-card' } as never)
class Card extends CustomElement {
  @Property.required()
  public accessor label!: InputSignal<string>;
  @Property(5, { alias: 'max-value' })
  public accessor max!: Aliased<InputSignal<number>, 'max-value'>;
  @Model(1)
  public accessor value!: ModelSignal<number>;
  @Property<InputSignal<(value: number) => string>>(String)
  public accessor format!: InputSignal<(value: number) => string>;
  @Property<InputSignal<Date | undefined>>()
  public accessor day!: InputSignal<Date | undefined>;
  @EventDecorator()
  public accessor closed!: Output<{ by: string }>;
  public destroyed = 0;

  public onDestroy(): void {
    this.destroyed++;
  }
}

/**
 * A component the sources do not describe.
 */
@WebComponent({ selector: 'x-story-plain' } as never)
class Plain extends CustomElement {
  @Property('none')
  public accessor label!: InputSignal<string>;
}

await renderWith(Card, '<p>{label()} {format()(value())}/{max()}</p>');
await renderWith(Plain, '<p>{label()}</p>');

/**
 * The canvas of the stories.
 */
let canvas: HTMLElement;

/**
 * What tells Storybook how the story went.
 */
const showError = vi.fn();
const showException = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  canvas = document.createElement('div');
  document.body.append(canvas);
});

afterEach(() => {
  canvas.remove();
});

/**
 * Shows a story in the canvas, as Storybook does.
 *
 * @param component - Its component.
 * @param args - Its args.
 * @param forceRemount - Whether the story starts again.
 * @param decorate - What its decorators render around it.
 * @param target - The canvas.
 * @returns What Storybook calls once the story leaves the page.
 */
const show = (component: unknown, args: object, forceRemount = false, decorate = (node: Node): unknown => node, target = canvas): Promise<() => void> => renderToCanvas({
  title: 'Card',
  name: 'Full',
  showMain: vi.fn(),
  showError,
  showException,
  forceRemount,
  storyFn: () => decorate(render(args as never, { component, canvasElement: target, id: 'card--full' } as StoryContext<XaendarRenderer>))
} as unknown as RenderContext<XaendarRenderer>, target);

/**
 * Reads what the component shows.
 *
 * @returns Its text.
 */
const text = (): string => canvas.querySelector('x-story-card, x-story-plain')!.shadowRoot!.textContent!.trim();

describe('render()', () => {
  it('shows the component with its args', async () => {
    await show(Card, { label: 'Pears', value: 2, 'max-value': 9, format: (value: number) => `#${value}` });

    expect(canvas.firstElementChild).toBeInstanceOf(Card);
    expect(text()).toBe('Pears #2/9');
  });

  it('changes the inputs in place, back to their default when their arg goes away', async () => {
    await show(Card, { label: 'Pears', value: 2, 'max-value': 9 });
    const card = canvas.firstElementChild as Card;

    await show(Card, { label: 'Apples', value: 3 });

    expect(canvas.firstElementChild).toBe(card);
    expect(card.destroyed).toBe(0);
    expect(text()).toBe('Apples 3/5');
  });

  it('gives an input holding a date the one chosen in its control, which is in milliseconds', async () => {
    const day = new Date(5);
    await show(Card, { label: 'Pears', day });
    const card = canvas.firstElementChild as Card;

    expect(card.day()).toBe(day);

    await show(Card, { label: 'Pears', day: 7 });
    const chosen = card.day();

    expect(chosen).toEqual(new Date(7));

    await show(Card, { label: 'Apples', day: 7 });

    expect(card.day()).toBe(chosen);
  });

  it('keeps the component within what the decorators render again', async () => {
    const frame = (node: Node): Node => {
      const section = document.createElement('section');
      section.append(node);
      return section;
    };
    await show(Card, { label: 'Pears' }, false, frame);
    const card = canvas.querySelector('x-story-card') as Card;

    await show(Card, { label: 'Apples' }, false, frame);

    expect(canvas.innerHTML).toBe('<section><x-story-card></x-story-card></section>');
    expect(canvas.querySelector('x-story-card')).toBe(card);
    expect(card.destroyed).toBe(0);
    expect(text()).toBe('Apples 1/5');
  });

  it('creates the component again when the story starts again, or shows another one', async () => {
    await show(Card, { label: 'Pears' });
    const card = canvas.firstElementChild as Card;
    await show(Card, { label: 'Pears' }, true);

    expect(canvas.firstElementChild).not.toBe(card);
    expect(card.destroyed).toBe(1);

    await show(Plain, {});

    expect(text()).toBe('none');
  });

  it('binds the args of a component without description, creating it again for one it was not given before', async () => {
    await show(Plain, {});
    const plain = canvas.firstElementChild;
    const clicked = vi.fn();
    await show(Plain, { label: 'Given', click: clicked });

    expect(canvas.firstElementChild).not.toBe(plain);
    expect(text()).toBe('Given');

    const click = new Event('click');
    canvas.firstElementChild!.dispatchEvent(click);

    expect(clicked).toHaveBeenCalledExactlyOnceWith(click);
  });

  it('logs the events with their value, calls the listener of the story and leaves the log of a spy to Storybook', async () => {
    const closed: string[] = [];
    await show(Card, { label: 'Pears', closed: (event: CustomEvent<{ by: string }>) => closed.push(event.detail.by) });
    const card = canvas.firstElementChild as Card;
    card.closed.dispatch({ by: 'me' });

    expect(closed).toEqual(['me']);
    expect(log.mock.calls).toEqual([['closed', { by: 'me' }]]);

    const spy = vi.fn();
    await show(Card, { label: 'Pears', closed: spy });
    card.closed.dispatch({ by: 'you' });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('logs a native event as it is', async () => {
    await show(Plain, { click: () => {} });
    const click = new Event('click');
    canvas.firstElementChild!.dispatchEvent(click);

    expect(log).toHaveBeenCalledExactlyOnceWith('click', click);
  });

  it('gives the controls the value a component sets to its model', async () => {
    await show(Card, { label: 'Pears', value: 2 });
    (canvas.firstElementChild as Card).value.set(3);

    expect(log).toHaveBeenCalledExactlyOnceWith('valueChange', 3);
    expect(emit).toHaveBeenCalledExactlyOnceWith(UPDATE_STORY_ARGS, { storyId: 'card--full', updatedArgs: { value: 3 } });
  });

  it('tells what a story lacks', async () => {
    await expect(show(undefined, {})).rejects.toThrow('The story card--full has no component to render');
    await expect(show(Card, { value: 1 })).rejects.toThrow('The story card--full gives no value to "label", a required input of Card');
  });
});

describe('renderToCanvas()', () => {
  it('destroys the component once the story leaves the page', async () => {
    const leave = await show(Card, { label: 'Pears' });
    const card = canvas.firstElementChild as Card;
    leave();
    leave();

    expect(card.destroyed).toBe(1);
    expect(canvas.childNodes).toHaveLength(0);
  });

  it('shows the nodes of a fragment, each time the story renders', async () => {
    const fragment = document.createDocumentFragment();
    const fill = (): Node => {
      fragment.append('text');
      return fragment;
    };
    await show(Plain, {}, false, fill);
    await show(Plain, {}, false, fill);

    expect(canvas.textContent).toBe('text');
  });

  // Happy DOM throws the error of a component to who puts it in the page, a browser reports it to the window
  it('tells Storybook the error of a component as it renders, or as its inputs change, and creates it again after', async () => {
    const failure = new Error('No price');
    const report = (error: Error | null): boolean => window.dispatchEvent(new ErrorEvent('error', { error }));
    await show(Card, { label: 'Pears' }, false, node => {
      report(failure);
      report(new Error('Another'));
      return node;
    });

    expect(showException).toHaveBeenCalledExactlyOnceWith(failure);

    await show(Card, { label: 'Pears' });
    const card = canvas.firstElementChild as Card;

    expect(text()).toBe('Pears 1/5');

    const update = show(Card, { label: 'Apples' });
    report(failure);
    await update;

    expect(showException).toHaveBeenCalledTimes(2);
    expect(card.destroyed).toBe(1);

    // The one of a `ResizeObserver` running late has no error, and one of the page once the story is shown is not of the story
    const next = show(Card, { label: 'Pears' });
    report(null);
    await next;
    report(failure);

    expect(showException).toHaveBeenCalledTimes(2);
  });

  it('gives an error to the story that renders, not to the others of the page', async () => {
    const other = document.createElement('div');
    document.body.append(other);
    onTestFinished(() => other.remove());
    const first = show(Plain, {}, false, undefined, other);
    const second = show(Plain, {});
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('No price') }));
    await Promise.all([first, second]);

    expect(showException).toHaveBeenCalledTimes(1);
    expect(other.childNodes).toHaveLength(1);
    expect(canvas.childNodes).toHaveLength(0);
  });

  it('refuses what is no node', async () => {
    await show(Plain, {}, false, () => '<p></p>');

    expect(showError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'The story "Full" of "Card" renders no node' }));
  });
});
