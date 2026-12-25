// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { rememberScroll } from './remember-scroll.utils';

describe('rememberScroll', () => {
  it('gives back the scroll of the element and of the ones inside it, the shadow roots included', () => {
    const element = document.createElement('div');
    element.innerHTML = '<p></p><section></section>';
    const [light, host] = element.children;
    host.attachShadow({ mode: 'open' }).innerHTML = '<div></div>';
    const deep = host.shadowRoot!.firstElementChild!;
    document.body.append(element);
    element.scrollTop = 10;
    light.scrollLeft = 20;
    deep.scrollTop = 30;

    const restore = rememberScroll(element);
    element.scrollTop = light.scrollLeft = deep.scrollTop = 0;
    host.scrollTop = 5;
    restore();

    expect([element.scrollTop, light.scrollLeft, deep.scrollTop, host.scrollTop]).toEqual([10, 20, 30, 5]);
  });
});
