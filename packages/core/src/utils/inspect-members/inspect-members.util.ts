import { INTERNAL_ALIAS_TO_ATTRIBUTE, INTERNAL_EVENTS, INTERNAL_QUERIES } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { InspectedMember } from '../../types/devtools/inspected-member.type';
import { getWebComponentMetadata } from '../get-metadata/get-metadata.util';
import { getSignalKind } from '../inspect-signal/inspect-signal.util';

/**
 * The fields the framework gives a component and a directive, no member of the class of the application.
 */
const FRAMEWORK_FIELDS: ReadonlySet<string> = /* @__PURE__ */ new Set(['_hostDirectives', '_context', '_hostDirectivesContext', '_state', '_root', '_element', '_exposedEvents']);

/**
 * Finds the members of a component or of a directive: its inputs, its models and its queries, then its fields, the
 * signals among them, then its events. A field declared `#private` is reachable by its class alone.
 *
 * Reading an input or a query creates its signal when nothing read it before, as the template would. A getter written by
 * the application is never called.
 *
 * @param owner - The component or the directive.
 * @returns The members.
 */
export function inspectMembers(owner: CustomElement | CustomDirective): InspectedMember[] {
  const instance = owner as unknown as Record<string, unknown>;
  const metadata = getWebComponentMetadata(owner.constructor);
  const members = new Array<InspectedMember>();
  for (const [alias, name] of Object.entries(metadata?.[INTERNAL_ALIAS_TO_ATTRIBUTE] ?? {}) as [string, string][]) {
    members.push(toMember(name, instance[name], alias));
  }

  for (const name of metadata?.[INTERNAL_QUERIES] ?? []) {
    members.push(toMember(name, instance[name], name));
  }

  const declared = new Set(members.map(({ name }) => name));
  for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(instance))) {
    if (!declared.has(name) && !FRAMEWORK_FIELDS.has(name)) {
      members.push(toMember(name, value, name));
    }
  }

  for (const name of metadata?.[INTERNAL_EVENTS] ?? []) {
    members.push({ name, kind: 'event', value: undefined });
  }

  return members;
}

/**
 * Describes a member holding a value.
 *
 * @param name - The name of the member.
 * @param value - Its value.
 * @param alias - The name the templates use.
 * @returns The member.
 */
function toMember(name: string, value: unknown, alias: string): InspectedMember {
  const kind = getSignalKind(value) ?? 'field';
  return alias === name ? { name, kind, value } : { name, kind, alias, value };
}
