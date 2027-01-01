// The type of the option `providers` of the fixtures, which `@xaendar/di` completes: a script declares it, which no import reaches
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../fixture-providers.d.ts" />
import { _testResources as testResources } from '@xaendar/reactivity';
import { setDeferBlockBehavior } from '../utils/defer-testing/defer-testing.util';

export type { ComponentFixture } from '../models/component-fixture/component-fixture';
export type { FixtureInputs } from '../types/component-fixture/fixture-inputs.type';
export type { FixtureOptions } from '../types/component-fixture/fixture-options.type';
export type { FixtureProvidersOption as _FixtureProvidersOption } from '../types/component-fixture/fixture-providers-option.type';
export type { DeferBlockBehavior } from '../types/defer-testing/defer-block-behavior.type';
export type { DeferBlockFixture } from '../types/defer-testing/defer-block-fixture.type';
export type { DeferBlockState } from '../types/defer-testing/defer-block-state.type';
export type { FakeElementInternals } from '../types/fake-element-internals/fake-element-internals.type';
export type { ClearTextOptions } from '../types/user-input/clear-text-options.type';
export type { PressOptions } from '../types/user-input/press-options.type';
export type { TabOptions } from '../types/user-input/tab-options.type';
export type { TypeTextOptions } from '../types/user-input/type-text-options.type';
export type { WhenStableOptions } from '../types/when-stable/when-stable-options.type';
export { _registerFixture, createFixture, destroyFixtures } from '../utils/component-fixture/component-fixture.util';
export { getDeferBlocks, setDeferBlockBehavior } from '../utils/defer-testing/defer-testing.util';
export { _createFixtureProviders } from '../utils/fixture-providers/fixture-providers.util';
export { installFakeElementInternals } from '../utils/fake-element-internals/fake-element-internals.util';
export { getDirective, getDirectives } from '../utils/get-directive/get-directive.util';
export { activeElement, blur, focus } from '../utils/user-input/focus.util';
export { selectOption, setChecked } from '../utils/user-input/form-controls.util';
export { press, tab } from '../utils/user-input/keyboard.util';
export { clearText, typeText } from '../utils/user-input/text-entry.util';
export { whenStable } from '../utils/when-stable/when-stable.util';

// The blocks rendered from now on are found by the tests, and play through
setDeferBlockBehavior('playthrough');
// whenStable waits for the resources loading from now on
testResources();
