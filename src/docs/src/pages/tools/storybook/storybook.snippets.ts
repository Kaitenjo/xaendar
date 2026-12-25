import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet of the stories of a component, shown by the page tools/storybook.
 */
export const STORIES: SourceFile = {
  name: 'src/qty-picker/qty-picker.stories.ts',
  lang: 'ts',
  code: `import type { Meta, Story } from '@xaendar/storybook';
import { QtyPickerComponent } from './qty-picker.xd.component';

const meta: Meta<QtyPickerComponent> = {
  component: QtyPickerComponent,
  args: { label: 'Pears', max: 10 }
};
export default meta;

export const Empty: Story<QtyPickerComponent> = {};
export const Full: Story<QtyPickerComponent> = { args: { value: 10 } };`
};

/**
 * The snippet of a story played, shown by the page tools/storybook.
 */
export const PLAY: SourceFile = {
  name: 'src/qty-picker/qty-picker.stories.ts',
  lang: 'ts',
  code: `import { expect, fn } from 'storybook/test';

export const Cleared: Story<QtyPickerComponent> = {
  args: { value: 3, cleared: fn() },
  play: async ({ canvasElement, args, userEvent }) => {
    const { shadowRoot } = canvasElement.querySelector('qty-picker')!;
    await userEvent.click(shadowRoot!.querySelector('.clear')!);
    await expect(args.cleared).toHaveBeenCalledOnce();
  }
};`
};

/**
 * The snippet of a decorator providing a value to every story, shown by the page tools/storybook.
 */
export const PROVIDER: SourceFile = {
  name: '.storybook/preview.ts',
  lang: 'ts',
  code: `import { createInjector, provideOn } from '@xaendar/di';
import type { Preview } from '@xaendar/storybook';
import { CART } from '../src/cart/cart.token';
import '../src/styles.css';

const preview: Preview = {
  tags: ['autodocs'],
  decorators: [
    story => {
      const holder = document.createElement('div');
      provideOn(holder, createInjector([{ token: CART, value: { items: [] } }], document));
      holder.append(story());
      return holder;
    }
  ]
};

export default preview;`
};
