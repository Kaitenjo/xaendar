import { createFixture, destroyFixtures, selectOption, setChecked, typeText, whenStable } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldValueDemoComponent } from './field-value-demo.xd.component';

/**
 * Mounts the example, with its form and its fields in order.
 */
function mount() {
  const fixture = createFixture(FieldValueDemoComponent);
  const form = fixture.query<HTMLFormElement>('form')!;
  const [attribute, name, people, lunch, dinner, newsletter] = fixture.queryAll<HTMLInputElement>('input');
  const [room, extras] = fixture.queryAll<HTMLSelectElement>('select');
  return { component: fixture.element, form, button: fixture.query<HTMLButtonElement>('button')!, attribute, name, people, lunch, dinner, newsletter, room, extras };
}

describe('FieldValueDemoComponent', () => {
  afterEach(() => destroyFixtures());

  it('gives the signals what the user writes', async () => {
    const { component, name, people, dinner, newsletter, room, extras } = mount();
    await whenStable();
    typeText(name, 'Alan', { replace: true });
    typeText(people, '5', { replace: true });
    setChecked(dinner);
    setChecked(newsletter);
    selectOption(room, 'large');
    selectOption(extras, 'parking');
    await whenStable();
    expect(JSON.parse(component.values())).toEqual({ name: 'Alan', people: 5, room: 'large', meal: 'dinner', extras: ['parking'], newsletter: true });
  });

  it('gives the fields what the code writes, but for the one bound by its attribute once the user edited it', async () => {
    const { component, form, button, attribute, name, people, dinner, newsletter, room } = mount();
    await whenStable();
    typeText(attribute, '!');
    button.click();
    await whenStable();
    expect([attribute.value, name.value, people.value, dinner.checked, newsletter.checked, room.value]).toEqual(['Ada!', 'Grace', '4', true, true, 'large']);

    form.reset();
    await whenStable();
    expect([name.value, component.name(), people.value, dinner.checked, component.meal()]).toEqual(['Ada', 'Ada', '2', false, null]);
  });
});
