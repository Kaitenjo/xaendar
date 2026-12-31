import type { InspectedEffect, InspectedMember } from '@xaendar/core/devtools';
import type { InspectedProvider } from '@xaendar/di/devtools';
import type { ValueView } from './value-view.type';

/**
 * The element selected in the tree.
 */
export type InspectedNode = {
  /**
   * What identifies it in the tree.
   */
  readonly id: number;
  /**
   * Its tag name.
   */
  readonly name: string;
  /**
   * The component, when the element is one, then its directives.
   */
  readonly owners: readonly OwnerView[];
  /**
   * The first effects of the component.
   */
  readonly effects: readonly EffectView[];
  /**
   * How many effects are left out of {@link effects}.
   */
  readonly moreEffects: number;
  /**
   * The providers an injection from the element finds, `undefined` in an application without `@xaendar/di`.
   */
  readonly providers?: readonly ProviderLevelView[];
};

/**
 * A component or a directive with its members.
 */
export type OwnerView = {
  /**
   * The name of the class.
   */
  readonly name: string;
  /**
   * What it is.
   */
  readonly kind: 'component' | 'directive';
  /**
   * Its members.
   */
  readonly members: readonly MemberView[];
};

/**
 * A member of a component or of a directive.
 */
export type MemberView = Omit<InspectedMember, 'value'> & {
  /**
   * What it holds, `undefined` for an event.
   */
  readonly value?: ValueView;
  /**
   * The value as JSON, when the panel can write it.
   */
  readonly json?: string;
  /**
   * What reads the signal: effects and computed signals. The last one is `… N more` when some are left out.
   */
  readonly readers: readonly string[];
};

/**
 * An effect with what it reads.
 */
export type EffectView = Pick<InspectedEffect, 'kind' | 'label'> & {
  /**
   * The signals its last run read.
   */
  readonly sources: readonly SourceView[];
};

/**
 * A signal something reads.
 */
export type SourceView = {
  /**
   * Its name, with the class or the module declaring it; `(signal)` when nothing tells, `…` for the ones left out, whose
   * number is the text of the value.
   */
  readonly name: string;
  /**
   * What it holds. A computed signal not evaluated yet is not evaluated for this.
   */
  readonly value: ValueView;
  /**
   * The signals a computed one reads, told the first time it is among the sources of the element.
   */
  readonly sources: readonly SourceView[];
};

/**
 * The providers of a level.
 */
export type ProviderLevelView = {
  /**
   * What gives them: `<tag-name>`, `injector of <tag-name>`, `root`.
   */
  readonly name: string;
  /**
   * The providers.
   */
  readonly providers: readonly ProviderView[];
};

/**
 * A provider.
 */
export type ProviderView = Omit<InspectedProvider, 'value'> & {
  /**
   * Its value, `undefined` when it does not exist yet.
   */
  readonly value?: ValueView;
};
