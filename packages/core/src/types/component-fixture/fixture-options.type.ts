import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { BindableEvents } from '../create-component/bindable-events.type';
import type { CreateComponentOptions } from '../create-component/create-component-options.type';
import type { ExposableBindings } from '../create-component/exposable-bindings.type';
import type { ExposedEventListener } from '../create-component/exposed-event-listener.type';
import type { FixtureInputs } from './fixture-inputs.type';

/**
 * The options of `createFixture`: where the component is mounted, the first values of its inputs, the listeners of its
 * events, and, as for `createComponent`, the directives applied to it, its scope and its content.
 *
 * @template Component - The component the fixture mounts.
 * @template Directives - The custom directives applied to the component, one per item of `directives`.
 */
export type FixtureOptions<Component extends CustomElement, Directives extends readonly CustomDirective[] = []> = Pick<CreateComponentOptions<Component, Directives>, 'directives' | 'scope' | 'content'> & {
  /**
   * The element the component is appended to, which stays in the document once the fixture is destroyed: an element
   * the test gave providers to (`provide` of `@xaendar/di`) before mounting the component. Left out, the fixture
   * appends a `<div>` to `document.body`, removed along with the component.
   */
  target?: Element,
  /**
   * The first values of the inputs to bind, set before the component is mounted, so that its `onInit` reads them: only
   * these inputs can be changed later, by `setInputs` of the fixture. A required input is given here, else the
   * creation throws as `createComponent` does.
   */
  inputs?: FixtureInputs<Component>,
  /**
   * The listeners of the events of the component, its outputs, the change events of its models and the native ones,
   * listened to as long as the fixture lives: a spy of the test runner records what the component dispatches.
   */
  events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>
};
