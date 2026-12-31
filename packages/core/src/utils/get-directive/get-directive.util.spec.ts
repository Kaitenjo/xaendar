// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomElement as CustomElementType } from '../../models/custom-element/custom-element';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { _enableHostDirectives } from '../enable-host-directives/enable-host-directives.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { CustomDirective } = await import('../../models/custom-directive/custom-directive');
// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();
const { CustomElement } = await import('../../models/custom-element/custom-element');
const { _scope, EMPTY_LAYOUT } = await import('../context/context.util');
const { _defineRender } = await import('../render-registry/render-registry.util');
const { _renderDirectiveElement } = await import('../render-element/render-element.util');
const { createFixture, destroyFixtures } = await import('../component-fixture/component-fixture.util');
const { getDirective, getDirectives } = await import('./get-directive.util');

class Tooltip extends CustomDirective { }
class RichTooltip extends Tooltip { }
class Highlight extends CustomDirective { }
class Unused extends CustomDirective { }

/**
 * Component holding `Tooltip` and `Highlight` as host directives, whose template renders an `<input>` applying
 * `RichTooltip` then `Tooltip`, a `<button>` applying `Highlight` and a `<p>` applying none, as compiled templates do.
 */
class Card extends CustomElement { }
Object.defineProperty(Card, Symbol.for('Symbol.metadata'), { value: { selector: 'x-get-directive-card', hostDirectives: [Tooltip, Highlight] } });
_defineRender(Card, function (this: CustomElementType, nodeStrategy: NodeStrategy) {
  const context = _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
  const root = this.shadowRoot as unknown as Element;
  _renderDirectiveElement(root, context, null, { tagName: 'input', directives: [{ selector: RichTooltip }, { selector: Tooltip }] });
  _renderDirectiveElement(root, context, null, { tagName: 'button', directives: [{ selector: Highlight }] });
  _renderDirectiveElement(root, context, null, { tagName: 'p' });
  return context;
});
customElements.define('x-get-directive-card', Card);

/**
 * Component without host directives nor template content.
 */
class Plain extends CustomElement { }
Object.defineProperty(Plain, Symbol.for('Symbol.metadata'), { value: { selector: 'x-get-directive-plain' } });
_defineRender(Plain, () => _scope(null, EMPTY_LAYOUT));
customElements.define('x-get-directive-plain', Plain);

afterEach(() => {
  destroyFixtures();
  document.body.replaceChildren();
});

describe('getDirective()', () => {
  it('finds the host directive of a component', () => {
    const { element } = createFixture(Card);

    expect(getDirective(element, Highlight)).toBe(element.hostDirectives.get(Highlight));
    expect(getDirective(element, Highlight)!.element).toBe(element);
  });

  it('finds the first directive a template applies, a subclass matching too', () => {
    const fixture = createFixture(Card);
    const input = fixture.query('input')!;

    expect(getDirective(input, Tooltip)).toBeInstanceOf(RichTooltip);
    expect(getDirective(input, Tooltip)!.element).toBe(input);
    expect(getDirective(input, RichTooltip)).toBe(getDirective(input, Tooltip));
  });

  it('finds the directive createFixture applies to the component, after its host directives', () => {
    const { element } = createFixture(Card, { directives: [RichTooltip] });

    expect(getDirective(element, Tooltip)).toBe(element.hostDirectives.get(Tooltip));
    expect(getDirective(element, RichTooltip)!.element).toBe(element);
  });

  it('finds nothing on an element no directive of the class is applied to', () => {
    const fixture = createFixture(Card);

    expect(getDirective(fixture.element, Unused)).toBeUndefined();
    expect(getDirective(fixture.query('p')!, Tooltip)).toBeUndefined();
    expect(getDirective(createFixture(Plain).element, Tooltip)).toBeUndefined();
    expect(getDirective(document.createElement('div'), Tooltip)).toBeUndefined();
  });

  it('finds nothing once the component is destroyed', () => {
    const fixture = createFixture(Card);
    const button = fixture.query('button')!;
    fixture.destroy();

    expect(getDirective(button, Highlight)).toBeUndefined();
  });
});

describe('getDirectives()', () => {
  it('finds the host directives first, then the ones applied to the component, in order', () => {
    const { element } = createFixture(Card, { directives: [RichTooltip] });
    const [host, applied] = getDirectives(element, Tooltip);

    expect([host, applied]).toEqual([element.hostDirectives.get(Tooltip), getDirective(element, RichTooltip)]);
    expect(applied).toBeInstanceOf(RichTooltip);
  });

  it('finds the directives a template applies, in order', () => {
    const fixture = createFixture(Card);
    const directives = getDirectives(fixture.query('input')!, Tooltip);

    expect(directives).toHaveLength(2);
    expect(directives[0]).toBeInstanceOf(RichTooltip);
    expect(directives[1]).not.toBeInstanceOf(RichTooltip);
  });

  it('gives an empty array when none is applied', () => {
    const fixture = createFixture(Card);

    expect(getDirectives(fixture.query('p')!, Tooltip)).toEqual([]);
    expect(getDirectives(fixture.element, Unused)).toEqual([]);
  });
});

describe('ComponentFixture.directive()', () => {
  it('finds the directive applied to an element of the shadow root', () => {
    const fixture = createFixture(Card);

    expect(fixture.directive('button', Highlight)).toBe(getDirective(fixture.query('button')!, Highlight));
    expect(fixture.directive('input', Tooltip)).toBeInstanceOf(RichTooltip);
  });

  it('finds nothing for an element no directive of the class is applied to, or a selector matching none', () => {
    const fixture = createFixture(Card);

    expect(fixture.directive('p', Tooltip)).toBeUndefined();
    expect(fixture.directive('select', Tooltip)).toBeUndefined();
  });
});
