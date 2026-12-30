import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * A function of a class, a decorator or an initializer, whatever it takes and returns.
 */
type Callback = (...args: unknown[]) => unknown;

/**
 * What a decorator of an `accessor` gives, or reads.
 */
type AccessorParts = { get?: () => unknown, set?: (value: unknown) => void, init?: Callback };

/**
 * A member with decorators, as Babel writes it: its decorators (one, or a list, each one after its receiver with
 * {@link HAS_RECEIVERS}), its kind (the index in {@link KINDS}) with the flags {@link IS_STATIC} and
 * {@link HAS_RECEIVERS}, its name (without `#`) and, for a private member only, the function reading it (the one it is,
 * for a method, a getter or a setter) and the one writing it.
 */
type DecoratedMember = [decorators: unknown, flags: number, name: PropertyKey, value?: Callback, write?: (instance: unknown, value: unknown) => void];

/**
 * The kinds of what a decorator is applied to, in the order Babel numbers them.
 */
const KINDS = ['field', 'accessor', 'method', 'getter', 'setter', 'class'];

/**
 * The flag of a static member.
 */
const IS_STATIC = 8;

/**
 * The flag of a member with a decorator called on an object (`@forms.field()`).
 */
const HAS_RECEIVERS = 16;

/**
 * Applies the decorators of a class, as the version `2023-11` of their proposal says: the function `@xaendar/cli` makes
 * the classes compiled by Babel call, from the entry `@xaendar/core/apply-decorators`, in place of the `applyDecs2311`
 * Babel would write in each module, whose arguments and result it has. An application holds this one alone, whatever the
 * libraries it uses.
 *
 * N.B. Deliberate: it is shorter than the one of Babel, every application downloading it. The errors on what a decorator
 * is given or returns are for who writes one, in development only; the functions of the private members get no name,
 * and two methods with the same name, which TypeScript refuses, are not an error.
 *
 * @param target - The class.
 * @param classDecorators - The decorators of the class, each one after its receiver with `classHasReceivers`.
 * @param members - The members with decorators, in the order of the class.
 * @param classHasReceivers - Whether a decorator of the class is called on an object.
 * @param brand - Tells whether an object is an instance of the class, for its private members.
 * @param parent - The class the class extends, whose metadata its own inherits.
 * @returns The functions the class calls to initialize its members (`e`) and the class its decorators give with the
 *   function initializing it (`c`), which a class reads after the members, once, and only when it has decorators.
 */
export function _applyDecs2311(target: Callback, classDecorators: unknown[], members: DecoratedMember[], classHasReceivers?: unknown, brand?: (value: unknown) => boolean, parent?: object): { e: Callback[], c: [klass: Callback, initialize: Callback] } {
  const metadataKey: symbol = (Symbol as { metadata?: symbol }).metadata ?? Symbol.for('Symbol.metadata');
  const metadata: object = Object.create((parent as Record<symbol, object | undefined> | undefined)?.[metadataKey] ?? null);
  const results = new Array<Callback>();
  // The initializers added by the methods, the getters and the setters: of the instances, then of the class
  const added: [Callback[]?, Callback[]?] = [];

  /**
   * Joins some initializers into the function the class calls: with the instance, unless they are of the class, and with
   * the first value of the member when they change it. It returns that value, or else the instance.
   */
  const join = (initializers: Callback[], isStatic?: unknown, changesValue?: boolean): Callback => (...args: unknown[]) => {
    const instance = isStatic ? target : args.shift();
    let [value] = args;
    for (const initializer of initializers) {
      value = changesValue ? initializer.call(instance, value) : (initializer.call(instance), value);
    }
    return changesValue ? value : instance;
  };

  /**
   * Applies the decorators of a member, or of the class (the last kind), from the last one, and returns the class.
   */
  const decorate = (owner: Callback, decorators: unknown[], hasReceivers: unknown, kind: number, name: PropertyKey, initializers: Callback[], isStatic?: unknown, has?: (value: unknown) => boolean, value?: Callback, write?: DecoratedMember[4]): Callback => {
    const isClass = kind > 4;
    // A field and an accessor have a value to initialize, and are both read and written
    const hasValue = kind < 2;
    const key = kind === 3 ? 'get' : kind === 4 ? 'set' : 'value';
    const changes = new Array<Callback>();
    const descriptor: PropertyDescriptor = !has
      ? kind && !isClass ? Object.getOwnPropertyDescriptor(owner, name)! : {}
      : hasValue
        ? { get() { return value!(this); }, set(given) { write!(this, given); } }
        : { [key]: value };
    /** Returns the object a private member is read from, once sure it has it. */
    const check = (object: unknown): unknown => {
      if (!has!(object)) {
        throw new TypeError(`${name as string} is not a member of the object`);
      }
      return object;
    };

    for (let i = decorators.length - 1; i >= 0; i -= hasReceivers ? 2 : 1) {
      const decorator = decorators[i] as Callback;
      let isApplied = false;
      const context: Record<string, unknown> = {
        kind: KINDS[kind],
        name,
        metadata,
        addInitializer(initializer: Callback) {
          if (DEV_MODE) {
            assertFunction(initializer, 'An initializer');
            if (isApplied) {
              throw new TypeError('addInitializer() was called after the decorator returned: call it while the decorator runs.');
            }
          }
          initializers.push(initializer);
        }
      };

      if (!isClass) {
        const access: Record<string, unknown> = context.access = { has: has ?? ((object: object) => name in object) };
        if (kind !== 4) {
          access.get = (object: Record<PropertyKey, unknown>) => !has ? object[name] : kind === 2 ? (check(object), descriptor.value) : descriptor.get!.call(check(object));
        }
        if (hasValue || kind === 4) {
          access.set = (object: Record<PropertyKey, unknown>, given: unknown) => {
            if (has) {
              descriptor.set!.call(check(object), given);
            } else {
              object[name] = given;
            }
          };
        }
        context.static = !!isStatic;
        context.private = !!has;
      }

      if (DEV_MODE) {
        assertFunction(decorator, `A decorator of ${String(name)}`);
      }
      const result = decorator.call(hasReceivers ? decorators[i - 1] : undefined, isClass ? owner : kind === 1 ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
      isApplied = true;
      if (DEV_MODE) {
        assertResult(result, kind, name);
      }

      if (result) {
        if (isClass) {
          owner = result as Callback;
        } else if (kind === 1) {
          const { get, set, init } = result as AccessorParts;
          descriptor.get = get ?? descriptor.get;
          descriptor.set = set ?? descriptor.set;
          if (init) {
            changes.unshift(init);
          }
        } else if (kind) {
          descriptor[key] = result;
        } else {
          changes.unshift(result as Callback);
        }
      }
    }

    if (hasValue) {
      results.push(join(changes, isStatic, true), join(initializers, isStatic));
    }
    if (kind && !isClass) {
      if (!has) {
        Object.defineProperty(owner, name, descriptor);
      } else if (kind === 2) {
        results.push(descriptor.value);
      } else {
        // The class gives the instance to the functions of a private member, but not to the ones of a static accessor
        const call = (part: 'get' | 'set'): Callback => kind === 1 && isStatic
          ? given => descriptor[part]!.call(owner, given)
          : (instance, given) => descriptor[part]!.call(instance, given);
        if (kind === 1) {
          results.splice(-1, 0, call('get'), call('set'));
        } else {
          results.push(call(key as 'get' | 'set'));
        }
      }
    }

    return owner;
  };

  /**
   * Writes the metadata of the decorators in the class.
   */
  const defineMetadata = (): unknown => Object.defineProperty(target, metadataKey, { configurable: true, enumerable: true, value: metadata });

  // The fields after the other members, and in each group the static members first
  for (const [isStatic, isField] of [[IS_STATIC, false], [0, false], [IS_STATIC, true], [0, true]] as const) {
    for (const [decorators, flags, name, value, write] of members) {
      const kind = flags & 7;
      if ((flags & IS_STATIC) === isStatic && !kind === isField) {
        const initializers = kind < 2 ? [] : added[isStatic ? 1 : 0] ??= [];
        const has = value && (isStatic ? (object: unknown) => object === target : brand);
        decorate(
          isStatic ? target : target.prototype,
          ([] as unknown[]).concat(decorators),
          flags & HAS_RECEIVERS,
          kind,
          value ? `#${name as string}` : typeof name === 'number' ? `${name}` : name,
          initializers,
          isStatic,
          has,
          value,
          write
        );
      }
    }
  }

  // The class gives itself to the function of its static members, as an instance does to the other
  for (const initializers of added) {
    if (initializers) {
      results.push(join(initializers));
    }
  }

  if (!classDecorators.length) {
    defineMetadata();
  }

  return {
    e: results,
    get c(): [klass: Callback, initialize: Callback] {
      const initializers = new Array<Callback>();
      target = decorate(target, classDecorators, classHasReceivers, 5, target.name, initializers);
      defineMetadata();
      return [target, join(initializers, true)];
    }
  };
}

/**
 * Ensures what a decorator is, or gives, is a function.
 *
 * @param value - The value.
 * @param subject - What the value is, starting the error.
 * @throws A `TypeError` when it is anything else.
 */
function assertFunction(value: unknown, subject: string): void {
  if (typeof value !== 'function') {
    throw new TypeError(`${subject} must be a function, not ${value === null ? 'null' : typeof value}.`);
  }
}

/**
 * Ensures what a decorator returned is nothing or what replaces the member: an object for an `accessor`, whose `get`,
 * `set` and `init` are functions, and a function for the others.
 *
 * @param result - What the decorator returned.
 * @param kind - The kind of what it decorates (the index in {@link KINDS}).
 * @param name - The name of what it decorates.
 * @throws A `TypeError` when it is anything else.
 */
function assertResult(result: unknown, kind: number, name: PropertyKey): void {
  if (result === undefined) {
    return;
  }

  const subject = `What a decorator of the ${KINDS[kind]} ${String(name)} returns`;
  if (kind !== 1) {
    assertFunction(result, subject);
    return;
  }

  if (typeof result !== 'object' || !result) {
    throw new TypeError(`${subject} must be an object with get, set or init.`);
  }

  for (const part of ['get', 'set', 'init']) {
    const value = (result as Record<string, unknown>)[part];
    if (value !== undefined) {
      assertFunction(value, `${subject} as ${part}`);
    }
  }
}
