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
});
