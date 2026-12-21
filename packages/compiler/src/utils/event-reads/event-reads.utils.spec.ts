import { describe, expect, it } from 'vitest';
import { validateExpression } from '../../parser/utils/expression-validator/expression-validator';
import { handlerReadsEvent, readsEvent } from './event-reads.utils';

const reads = (source: string) => readsEvent(validateExpression(source).node);

describe('readsEvent', () => {
  it.each([
    ['$event'],
    ['$event.target'],
    ['$event?.detail.value'],
    ['format($event.detail, 2)'],
    ['$event.key === \'Enter\''],
    ['{ $event }'],
    ['{ value: $event.target }'],
    ['[$event]']
  ])('finds the read of $event in %s', source => {
    expect(reads(source)).toBe(true);
  });

  it.each([
    ['item'],
    ['item.$event'],
    ['{ $event: 1 }'],
    ['format(a, \'$event\')'],
    ['$even']
  ])('finds no read of $event in %s', source => {
    expect(reads(source)).toBe(false);
  });
});

describe('handlerReadsEvent', () => {
  it('tells whether the handler of an event reads $event', () => {
    expect(handlerReadsEvent('$event.preventDefault')).toBe(true);
    expect(handlerReadsEvent('handlers[$event.type]')).toBe(true);
    expect(handlerReadsEvent('save')).toBe(false);
    expect(handlerReadsEvent('item.$event')).toBe(false);
    expect(handlerReadsEvent('$eventName')).toBe(false);
    expect(handlerReadsEvent('my$event')).toBe(false);
  });

  it('reads $event after a spread, which is no member, and not after the dot of a member of a number', () => {
    expect(handlerReadsEvent('handlers[[...$event.path][0]]')).toBe(true);
    expect(handlerReadsEvent('handlers[{ ...$event }.type]')).toBe(true);
    expect(handlerReadsEvent('item?.$event')).toBe(false);
    expect(handlerReadsEvent('1..$event')).toBe(false);
  });

  it('reads $event written with a Unicode escape, as the code reads it', () => {
    expect(handlerReadsEvent('\\u0024event.preventDefault')).toBe(true);
    expect(handlerReadsEvent('handlers[\\u{24}event.type]')).toBe(true);
    expect(handlerReadsEvent('item.\\u0024event')).toBe(false);
  });
});
