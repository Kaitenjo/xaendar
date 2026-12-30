// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { SVG_NS } from '../../costants';
import type { RenderElement } from '../../types/render-element.type';
import { copyElement } from './element-copy.util';

describe('copyElement', () => {
  it('copies the elements of a constant from the second on, writing their attributes once', () => {
    const statics = ['class', 'cell', 'data-id', '1'];
    const config: RenderElement = Object.freeze({ tagName: 'td', statics });
    expect(copyElement(config, statics)).toBeUndefined();
    const second = copyElement(config, statics)!;
    expect(second.outerHTML).toBe('<td class="cell" data-id="1"></td>');
    expect(second.ownerDocument).toBe(document);

    const setAttribute = vi.spyOn(Element.prototype, 'setAttribute');
    const third = copyElement(config, statics)!;
    expect(third).not.toBe(second);
    expect(third.outerHTML).toBe(second.outerHTML);
    expect(setAttribute).not.toHaveBeenCalled();
    setAttribute.mockRestore();
  });

  it('keeps a model for each constant, in its namespace', () => {
    const statics = ['xlink:href', '#a'];
    const configs: RenderElement[] = [{ tagName: 'use', namespace: 1, statics }, { tagName: 'use', statics }];
    const copies = configs.map(config => copyElement(config, statics) ?? copyElement(config, statics)!);
    expect(copies.map(({ namespaceURI }) => namespaceURI)).toEqual([SVG_NS, 'http://www.w3.org/1999/xhtml']);
    expect(copies[0].getAttribute('xlink:href')).toBe('#a');
  });

  it('never copies a media element muted by its attribute, which only its property mutes', () => {
    const statics = ['autoplay', '', 'muted', ''];
    const config: RenderElement = { tagName: 'video', statics };
    expect([copyElement(config, statics), copyElement(config, statics), copyElement(config, statics)]).toEqual([undefined, undefined, undefined]);
  });
});
