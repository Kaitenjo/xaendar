import { describe, expect, expectTypeOf, it } from 'vitest';
import type { AbstractConstructor } from './abstract-constructor.type';
import type { Constructor } from './constructor.type';

/**
 * A class of the specs.
 */
class Card {
  /**
   * The title.
   */
  public title = 'Card';
}

/**
 * A class with a type parameter.
 */
class Box<Value> {
  /**
   * What the box holds.
   */
  public value?: Value;
}

/**
 * An abstract class.
 */
abstract class Shape {
  /**
   * The name of the shape.
   */
  public abstract readonly name: string;
}

/**
 * Creates an instance of a class.
 *
 * @param type - The class.
 * @returns The instance.
 */
function create<Instance extends object>(type: Constructor<Instance>): Instance {
  return new type();
}

/**
 * Keeps the items that are instances of a class.
 *
 * @param items - The items.
 * @param type - The class, abstract or not.
 * @returns The instances.
 */
function instancesOf<Instance extends object>(items: readonly unknown[], type: AbstractConstructor<Instance>): Instance[] {
  return items.filter((item): item is Instance => item instanceof type);
}

describe('Constructor and AbstractConstructor', () => {
  it('give the instances of a class, only AbstractConstructor accepting an abstract one', () => {
    expectTypeOf(create(Card)).toEqualTypeOf<Card>();
    expectTypeOf(instancesOf([], Card)).toEqualTypeOf<Card[]>();
    expectTypeOf(instancesOf([], Shape)).toEqualTypeOf<Shape[]>();
    // @ts-expect-error an abstract class cannot be called with `new`
    expectTypeOf<typeof Shape>().toExtend<Constructor<Shape>>();
  });

  it('give the instances of a class known by its signature alone, whose prototype is any', () => {
    const type: new () => Card = Card;

    expectTypeOf(create(type)).toEqualTypeOf<Card>();
    expectTypeOf(instancesOf([], type)).toEqualTypeOf<Card[]>();
  });

  it('give the instances of a generic class with its type arguments, unknown when it is passed without', () => {
    expectTypeOf(create(Box<number>)).toEqualTypeOf<Box<number>>();
    expectTypeOf(create(Box)).toEqualTypeOf<Box<unknown>>();
  });

  it('type the prototype, which instanceof narrows to', () => {
    const type: Constructor<Card> = Card;
    const items: unknown[] = [new Card(), 'Card'];
    const cards = items.filter(item => item instanceof type);

    expectTypeOf(type.prototype).toEqualTypeOf<Card>();
    expectTypeOf(cards).toEqualTypeOf<Card[]>();
    expect(cards).toEqual([items[0]]);
  });
});
