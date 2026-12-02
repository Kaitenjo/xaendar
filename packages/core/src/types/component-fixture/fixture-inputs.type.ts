import type { NoArgsFunction } from '@xaendar/types';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { BindableProperties } from '../create-component/bindable-properties.type';
import type { ExposableBindings } from '../create-component/exposable-bindings.type';

/**
 * The values of the inputs a test gives to `createFixture`, by the name a template binds them with: the inputs the
 * component declares, with the type they accept from outside, and the ones its host directives expose, with any value.
 *
 * @template Component - The component the fixture mounts.
 */
export type FixtureInputs<Component extends CustomElement> = {
  [Name in keyof ExposableBindings<BindableProperties<Component>, NoArgsFunction<unknown>>]?:
    ExposableBindings<BindableProperties<Component>, NoArgsFunction<unknown>>[Name] extends NoArgsFunction<infer Value> | undefined ? Value : never
};
