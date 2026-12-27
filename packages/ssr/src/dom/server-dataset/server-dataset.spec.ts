import { describe, expect, it } from 'vitest';
import { ServerElement } from '../server-element/server-element';

describe('the dataset of an element of the server', () => {
  it('reads, writes and removes the data attributes by their camelCase names', () => {
    const element = new ServerElement();
    const { dataset } = element;
    element.setAttribute('data-user-id', '42');

    expect(dataset['userId']).toBe('42');
    expect('userId' in dataset).toBe(true);
    expect('other' in dataset).toBe(false);
    dataset['openState'] = 'closed';
    Object.assign(dataset, { count: 3 });
    expect(element.getAttribute('data-open-state')).toBe('closed');
    expect(element.getAttribute('data-count')).toBe('3');

    delete dataset['userId'];
    delete dataset['missing'];
    expect(element.getAttributeNames()).toEqual(['data-open-state', 'data-count']);
    expect(element.dataset).toBe(dataset);
  });

  it('lists the data attributes alone', () => {
    const element = new ServerElement();
    element.setAttribute('id', 'a');
    element.setAttribute('data-user-id', '42');

    expect({ ...element.dataset }).toEqual({ userId: '42' });
    expect(Object.keys(element.dataset)).toEqual(['userId']);
    expect(Object.hasOwn(element.dataset, 'id')).toBe(false);
  });

  it('holds nothing under a name that is not camelCase nor a symbol, and rejects writing it, as a browser', () => {
    const { dataset } = new ServerElement();

    expect(dataset['user-id']).toBeUndefined();
    expect(Reflect.get(dataset, Symbol.iterator)).toBeUndefined();
    expect(String(dataset)).toBe('[object Object]');
    expect(() => dataset['user-id'] = '1').toThrow('"user-id" is not a valid name of the dataset: write it in camelCase.');
  });
});
