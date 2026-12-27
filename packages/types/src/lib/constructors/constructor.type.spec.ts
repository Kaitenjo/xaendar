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
 * The static members a class is asked for.
 */
interface CardStatics {
  /**
   * The tag of the card.
   */
  readonly tag: string;
}

/**
 * A class with the static members.
 */
class TaggedCard extends Card {
  /**
   * The tag of the card.
   */
  public static readonly tag = 'x-card' as const;
}

/**
 * An abstract class with the static members.
 */
abstract class CardBase extends Card {
  /**
   * The tag of the card.
   */
  public static readonly tag: string = '';
}

/**
 * A class with the static members of its parent class and another constructor.
 */
class SizedCard extends CardBase {
  /**
   * Creates the card.
   *
   * @param size - The size of the card.
   */
  constructor(public readonly size: number) {
    super();
  }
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

  it('ask for the static members of an interface', () => {
    expectTypeOf<typeof TaggedCard>().toExtend<Constructor<Card, CardStatics>>();
    expectTypeOf<typeof TaggedCard>().toExtend<AbstractConstructor<Card, CardStatics>>();
    // @ts-expect-error the class has no static `tag`
    expectTypeOf<typeof Card>().toExtend<Constructor<Card, CardStatics>>();
    // @ts-expect-error the class has no static `tag`
    expectTypeOf<typeof Shape>().toExtend<AbstractConstructor<Shape, CardStatics>>();
  });

  it('ask for the static members of a class, not for its constructor', () => {
    const type: Constructor<Card, typeof CardBase> = SizedCard;

    expectTypeOf<typeof SizedCard>().toExtend<AbstractConstructor<Card, typeof CardBase>>();
    // @ts-expect-error the class has no static `tag`
    expectTypeOf<typeof Card>().toExtend<Constructor<Card, typeof CardBase>>();
    expectTypeOf(new type(1)).toEqualTypeOf<Card>();
    expect(new type(1)).toBeInstanceOf(SizedCard);
  });

  it('give the static members of the class to a generic function', () => {
    const tagOf = <Statics extends CardStatics>(type: Constructor<Card, Statics>): Statics['tag'] => type.tag;

    expectTypeOf(tagOf(TaggedCard)).toEqualTypeOf<'x-card'>();
    expect(tagOf(TaggedCard)).toBe('x-card');
  });
});
