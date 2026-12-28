import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { appendBlockPosition, getContentAnchor, isLastRenderedChild, rendersBlock } from './block-position.utils';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';

describe('isLastRenderedChild', () => {
  it('is true for the last node, and for a node followed only by declarations rendering nothing', () => {
    const nodes = parseTemplate('<p></p>@if (a) { x }@let b = 1;<template t()>t</template>');

    expect(isLastRenderedChild(nodes, 1)).toBe(true);
    expect(isLastRenderedChild(nodes, 3)).toBe(true);
  });

  it('is false for a node followed by one rendering something', () => {
    const nodes = parseTemplate('@if (a) { x }@let b = 1;{ b }');

    expect(isLastRenderedChild(nodes, 0)).toBe(false);
    expect(isLastRenderedChild(parseTemplate('@for (item of items; track item) { x }@render t()<template t()>t</template>'), 0)).toBe(false);
  });
});

describe('getContentAnchor', () => {
  it('forwards the anchor of the block to its content, and none for the last block of its parent', () => {
    expect(getContentAnchor(false)).toBe('anchor');
    expect(getContentAnchor(true)).toBeUndefined();
  });
});

describe('appendBlockPosition', () => {
  it('appends last: true to the members of the last block of its parent', () => {
    const members = ['content: try0'];
    appendBlockPosition(members, true);

    expect(members).toEqual(['content: try0', 'last: true']);
  });

  it('leaves the members of any other block as they are', () => {
    const members = ['content: try0'];
    appendBlockPosition(members, false);

    expect(members).toEqual(['content: try0']);
  });
});

describe('rendersBlock', () => {
  it('is true for nodes rendering a block, in the children of their elements too, or an element structural directives are applied to', () => {
    expect(rendersBlock(parseTemplate('<p>text</p>@if (a) { x }'))).toBe(true);
    expect(rendersBlock(parseTemplate('<ul><li>@for (item of items; track item) { x }</li></ul>'))).toBe(true);
    expect(rendersBlock(parseTemplate('<template t()>t</template>@render t()'))).toBe(true);
    expect(rendersBlock(parseTemplate('<p><b *visible>x</b></p>'))).toBe(true);
  });

  it('is false for nodes rendering only elements, texts and declarations', () => {
    expect(rendersBlock(parseTemplate('<p><b>{ a }</b></p>text@let b = 1;'))).toBe(false);
  });
});

describe('rendersBlock with the nodes of an extension', () => {
  it('is true for a node of an extension, which may take a container of the scope as a block does', () => {
    expect(rendersBlock(parseTemplate('<p>text</p>@bang 1;', createRegistry([fakeExtension])))).toBe(true);
  });
});
