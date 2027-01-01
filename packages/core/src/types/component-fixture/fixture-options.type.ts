import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { BindableEvents } from '../create-component/bindable-events.type';
import type { CreateComponentOptions } from '../create-component/create-component-options.type';
import type { ExposableBindings } from '../create-component/exposable-bindings.type';
import type { ExposedEventListener } from '../create-component/exposed-event-listener.type';
import type { FixtureInputs } from './fixture-inputs.type';
import type { FixtureProvidersOption } from './fixture-providers-option.type';

/**
 * The options of `createFixture`: where the component is mounted, the first values of its inputs, the listeners of its
 * events, the providers of `@xaendar/di` it replaces, and, as for `createComponent`, the directives applied to it, its scope and its content.
 *
 * @template Component - The component the fixture mounts.
 * @template Directives - The custom directives applied to the component, one per item of `directives`.
 * @template Values - The types of the values of `providers`, in their order.
 */
export type FixtureOptions<Component extends CustomElement, Directives extends readonly CustomDirective[] = [], Values extends readonly unknown[] = []> = Pick<CreateComponentOptions<Component, Directives>, 'directives' | 'scope' | 'content'> & {
  /**
   * The element the component is appended to, which stays in the document once the fixture is destroyed, such as the
   * one of a component it is meant to be in. Left out, the fixture appends a `<div>` to `document.body`, removed along
   * with the component. To replace services of `@xaendar/di`, give {@link providers}.
   */
  target?: Element,
  /**
   * The providers of `@xaendar/di` the test replaces, as `createInjector` takes them, without initializers: the
   * component and everything below it, the components it renders and its content included, find them in place of any
   * provider of the same token, the ones they declare themselves included, or where nobody gives it.
   *
   * Each value is created once for the fixture, the first time it is injected, as by a provider of the component: what
   * it injects is looked up from the component. It is disposed of with the fixture, and nobody outside finds it: a
   * service of the root (`provideRoot`, `@ProvideIn('root')`) or of a route still injects the real ones, unless the
   * list gives it too, `providers: [OrderService, { token: ApiClient, class: FakeApi }]`. With `provideHttp` of
   * `@xaendar/http` in the list, `httpRequest()` and the `HttpClient` go through its interceptors here, and nowhere else:
   * `providers: [...provideHttp(withInterceptors([fakeServer]))]`. In development only.
   */
  providers?: FixtureProvidersOption<Values>,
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
