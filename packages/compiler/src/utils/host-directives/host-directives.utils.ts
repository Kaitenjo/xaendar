import { describeDuplicateHostDirective, describeEventExposure, describeInputExposure, isEngineMember } from '@xaendar/internals';
import { CompilerOptions, Expression, isArrayLiteralExpression, isObjectLiteralExpression, isPropertyAssignment, isShorthandPropertyAssignment, isSpreadElement, isStringLiteralLike, Node, ObjectLiteralElementLike, ObjectLiteralExpression } from 'typescript';
import { findOption, findUnnamedOption, getOptionValue, getStringOption, unwrapOption } from '../decorator-options/decorator-options.utils';
import { ComponentPropertyMetadata } from '../../type-checker/models/component-property-metadata/component-property-metadata.model';
import { ComponentMetadata } from '../../types/component-metadata.type';
import type { Exposure } from '../../types/exposure.type';
import type { ExtractBindings } from '../../types/extract-bindings.type';
import type { HostDirectiveDeclaration } from '../../types/host-directive-declaration.type';
import type { HostDirectiveSource } from '../../types/host-directive-source.type';
import type { WebComponentDecorator } from '../../types/typescript-decorator-nodes/web-component-decorator.type';
import { resolveClassReference } from '../resolve-declaration/resolve-declaration.utils';

/**
 * Adds to the metadata of a component the inputs and the events its host directives expose, the ones of its ancestors
 * first: they are bound from the templates using the component as if the component declared them, under the name they
 * are exposed with.
 *
 * A directive that can't be resolved, an input or an event it doesn't declare, and a name already used by an input or an
 * event of the component are skipped here: {@link checkHostDirectives} reports them.
 *
 * @param bindings - The properties and the events of the component, filled in place.
 * @param sources - The decorators declaring the host directives of the component, the ones of its ancestors first.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the directives are resolved.
 * @param extractBindings - Extracts the properties and the events of a directive.
 * @throws If two properties of a directive resolve to the same name.
 */
export function addHostDirectiveBindings({ properties, events }: Pick<ComponentMetadata, 'properties' | 'events'>, sources: readonly HostDirectiveSource[], compilerOptions: CompilerOptions | undefined, extractBindings: ExtractBindings): void {
  for (let i = 0; i < sources.length; i++) {
    const { sourceFile, decorator } = sources[i];
    const directives = readHostDirectives(decorator);
    if (!directives?.length) {
      continue;
    }

    for (let j = 0; j < directives.length; j++) {
      const { directive, properties: dirProperties, events: dirEvents } = directives[j];
      const resolved = dirProperties?.length || dirEvents?.length ? resolveClassReference(sourceFile, directive, compilerOptions) : undefined;
      const exposed = resolved && extractBindings(resolved);
      if (!exposed) {
        continue;
      }

      if (dirProperties?.length) {
        for (let k = 0; k < dirProperties.length; k++) {
          const { name, alias } = dirProperties[k];
          const property = exposed.properties.get(name);
          if (property && !properties.has(alias)) {
            properties.set(alias, new ComponentPropertyMetadata(property.name, property.type, {
              required: property.required,
              alias: alias === property.name ? undefined : alias,
              declaration: property.declaration,
              exposed: true
            }));
          }
        }
      }

      if (dirEvents?.length) {
        for (let k = 0; k < dirEvents.length; k++) {
          const { name, alias } = dirEvents[k];
          const event = exposed.events.get(name);
          if (event && !events.has(alias)) {
            events.set(alias, { ...event, exposed: true });
          }
        }
      }
    }
  }
}

/**
 * Tells whether a `@WebComponent` decorator declares host directives.
 *
 * @param decorator - The decorator.
 * @returns `true` when it lists at least one in an array literal.
 */
export function hasHostDirectives(decorator: WebComponentDecorator): boolean {
  return !!readHostDirectives(decorator)?.length;
}

/**
 * Checks the host directives of a component, the ones of its ancestors included, as the runtime does when the class is
 * registered: the classes of the chain and their host directives are one, so a directive is declared once along the
 * chain, it declares the inputs and the events it exposes, an input is exposed with a name no input, no member of the
 * classes of the chain and no other exposed input has, since the component gets an accessor with that name, and an
 * event with a name no event of the component and no other exposed event has.
 *
 * @param sources - The decorators declaring the host directives of the component, the ones of its ancestors first.
 * @param component - The name of the class of the component, its properties and events (inherited ones included,
 *   exposed ones excluded) and the names of the members of its classes.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the directives are resolved.
 * @param extractBindings - Extracts the properties and the events of a directive.
 * @param report - Reports a problem: on the node of the exposure or of the directive when the component declares it,
 *   `undefined` when an ancestor does.
 * @throws If two properties of a directive resolve to the same name.
 */
export function checkHostDirectives(sources: readonly HostDirectiveSource[], component: Pick<ComponentMetadata, 'className' | 'properties' | 'events'> & { members: ReadonlySet<string> }, compilerOptions: CompilerOptions | undefined, extractBindings: ExtractBindings, report: (message: string, node: Node | undefined) => void): void {
  const { className, properties, events, members } = component;
  const declared = new Set<Node>();
  const inputs = new Set<string>();
  const outputs = new Set<string>();
  for (let i = 0; i < sources.length; i++) {
    const { sourceFile, decorator, own } = sources[i];
    const directives = readHostDirectives(decorator);
    if (!directives?.length) {
      continue;
    }

    for (let j = 0; j < directives.length; j++) {
      const { directive, properties: dirProperties, events: dirEvents } = directives[j];
      const resolved = resolveClassReference(sourceFile, directive, compilerOptions);
      if (!resolved) {
        continue;
      }

      const directiveName = resolved.declaration.name?.text;
      if (declared.has(resolved.declaration)) {
        report(describeDuplicateHostDirective(className, directiveName), own ? directive : undefined);
        continue;
      }

      declared.add(resolved.declaration);
      const exposed = dirProperties?.length || dirEvents?.length ? extractBindings(resolved) : undefined;
      if (!exposed) {
        continue;
      }

      if (dirProperties?.length) {
        for (let k = 0; k < dirProperties.length; k++) {
          const { name, alias, node } = dirProperties[k];
          const message = describeInputExposure(exposed.properties.has(name), properties.has(alias) || inputs.has(alias), members.has(alias) || isEngineMember(alias), name, alias, className, directiveName);
          if (message) {
            report(message, own ? node : undefined);
          }

          inputs.add(alias);
        }
      }

      if (dirEvents?.length) {
        for (let k = 0; k < dirEvents.length; k++) {
          const { name, alias, node } = dirEvents[k];
          const message = describeEventExposure(exposed.events.has(name), events.has(alias) || outputs.has(alias), name, alias, className, directiveName);
          if (message) {
            report(message, own ? node : undefined);
          }

          outputs.add(alias);
        }
      }
    }
  }
}

/**
 * Reads the `hostDirectives` of a `@WebComponent` decorator: each one is the class of the directive, or an object literal
 * with its class (`directive`) and the properties and events it exposes.
 *
 * @param decorator - The `@WebComponent` decorator to read.
 * @returns The host directives, `undefined` when the decorator declares none as an array literal, or its options are not
 *   an object literal.
 */
export function readHostDirectives(decorator: WebComponentDecorator): HostDirectiveDeclaration[] | undefined {
  const argument = decorator.expression.arguments[0];
  const options = argument && unwrapOption(argument);
  const list = options && isObjectLiteralExpression(options) ? getOptionExpression(options, 'hostDirectives') : undefined;
  if (!list || !isArrayLiteralExpression(list)) {
    return;
  }

  const declarations = new Array<HostDirectiveDeclaration>();
  for (let i = 0; i < list.elements.length; i++) {
    const element = unwrapOption(list.elements[i]);
    if (isSpreadElement(element)) {
      continue;
    }

    if (!isObjectLiteralExpression(element)) {
      declarations.push({ directive: element });
      continue;
    }

    const directive = getOptionExpression(element, 'directive');
    if (directive) {
      declarations.push({ directive, properties: readExposures(getOptionExpression(element, 'properties')), events: readExposures(getOptionExpression(element, 'events')) });
    }
  }

  return declarations;
}

/**
 * Tells whether a `@WebComponent` declares host directives: a list that is no array literal, which only a class the
 * compiler does not compile may give, may hold some.
 *
 * @param decorator - The `@WebComponent` decorator to read.
 * @returns `true` when it does.
 */
export function declaresHostDirectives(decorator: WebComponentDecorator): boolean {
  const argument = decorator.expression.arguments[0];
  const options = argument && unwrapOption(argument);
  const list = options && isObjectLiteralExpression(options) ? getOptionExpression(options, 'hostDirectives') : undefined;
  return !!list && !(isArrayLiteralExpression(list) && !list.elements.length);
}

/**
 * Gets the expression a property of an object literal is set to.
 *
 * @param object - The object literal to read.
 * @param name - The name of the property.
 * @returns The initializer of the property, or the name itself for a shorthand one (`{ directive }`), `undefined` when the object has no such property.
 */
function getOptionExpression(object: ObjectLiteralExpression, name: string): Expression | undefined {
  const property = findOption(object, name);
  return property && (isPropertyAssignment(property) || isShorthandPropertyAssignment(property)) ? getOptionValue(property) as Expression : undefined;
}

/**
 * Describes what the compiler cannot read in the `hostDirectives` of a `@WebComponent`, which it would leave out: a
 * value that is not an array literal, a spread, a host directive whose options are not written one by one or lack
 * `directive`, exposed `properties` or `events` that are not an array literal of string literals and of objects with a
 * string literal `name` and `alias`.
 *
 * @param option - The `hostDirectives` option, if any.
 * @param className - The name of the class of the component.
 * @returns The message and the node of each problem.
 */
export function describeUnreadableHostDirectives(option: ObjectLiteralElementLike | undefined, className: string): Array<readonly [string, Node]> {
  const problems = new Array<readonly [string, Node]>();
  const list = getOptionValue(option);
  if (!option) {
    return problems;
  }

  const prefix = `The hostDirectives option of ${className}`;
  if (!list || !isArrayLiteralExpression(list)) {
    problems.push([`${prefix} must be an array literal: the compiler reads it from the source`, list ?? option]);
    return problems;
  }

  for (let i = 0; i < list.elements.length; i++) {
    const element = unwrapOption(list.elements[i]);
    if (isSpreadElement(element)) {
      problems.push([`${prefix} must list each host directive: the compiler reads it from the source, never through a spread`, element]);
    } else if (isObjectLiteralExpression(element)) {
      const unnamed = findUnnamedOption(element);
      if (unnamed) {
        problems.push([`${prefix} must write the options of each host directive one by one, never through a spread or a computed name`, unnamed]);
      } else if (!findOption(element, 'directive')) {
        problems.push([`${prefix} must name the class of each host directive in its directive option`, element]);
      }

      describeUnreadableExposures(findOption(element, 'properties'), `${prefix} must expose properties`, problems);
      describeUnreadableExposures(findOption(element, 'events'), `${prefix} must expose events`, problems);
    }
  }

  return problems;
}

/**
 * Describes what the compiler cannot read in the properties or the events a host directive exposes (see
 * {@link describeUnreadableHostDirectives}).
 *
 * @param option - The `properties` or `events` option, if any.
 * @param prefix - The start of the messages.
 * @param problems - The problems, filled.
 */
function describeUnreadableExposures(option: ObjectLiteralElementLike | undefined, prefix: string, problems: Array<readonly [string, Node]>): void {
  const list = getOptionValue(option);
  if (!option) {
    return;
  }

  if (!list || !isArrayLiteralExpression(list)) {
    problems.push([`${prefix} as an array literal`, list ?? option]);
    return;
  }

  for (let i = 0; i < list.elements.length; i++) {
    const element = unwrapOption(list.elements[i]);
    if (!isStringLiteralLike(element) && !(isObjectLiteralExpression(element) && getStringOption(getOptionValue(findOption(element, 'name'))) && getStringOption(getOptionValue(findOption(element, 'alias'))))) {
      problems.push([`${prefix} as string literals, or objects with a string literal name and alias`, element]);
    }
  }
}

/**
 * Reads the properties or the events a host directive exposes: each element of the array literal is either a string
 * literal, the name exposed with its own name, or an object literal with the `name` and the `alias` as string literals.
 * Any other element is ignored.
 *
 * @param expression - The expression to read.
 * @returns The exposures, `undefined` when the expression is not an array literal.
 */
function readExposures(expression: Expression | undefined): Exposure[] | undefined {
  if (!expression || !isArrayLiteralExpression(expression)) {
    return;
  }

  const exposures = new Array<Exposure>();
  for (let i = 0; i < expression.elements.length; i++) {
    const element = unwrapOption(expression.elements[i]);
    if (isStringLiteralLike(element)) {
      exposures.push({ name: element.text, alias: element.text, node: element });
    } else if (isObjectLiteralExpression(element)) {
      const name = getOptionExpression(element, 'name');
      const alias = getOptionExpression(element, 'alias');
      if (name && alias && isStringLiteralLike(name) && isStringLiteralLike(alias)) {
        exposures.push({ name: name.text, alias: alias.text, node: element });
      }
    }
  }

  return exposures;
}
