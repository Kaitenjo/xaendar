import type { ExtensionAttributeCompletion, ExtensionAttributeContext } from '@xaendar/compiler/extension';

/**
 * The attribute marking the content of an element.
 */
const MARKER = 'i18n';

/**
 * The prefix of the attribute marking one of the attributes of an element: `i18n.title`.
 */
const ATTRIBUTE_PREFIX = 'i18n.';

/**
 * The prefix of the name of an attribute written as an attribute, whatever the element, `attr.title`.
 */
const NATIVE_PREFIX = 'attr.';

/**
 * What the value of a marker can be: `meaning|description@@id`, each part optional.
 */
const VALUES: readonly ExtensionAttributeCompletion[] = [
  { name: 'meaning|description@@id', detail: 'The meaning (in the id), the description for the translators and the id, each optional', insert: '${1:meaning}|${2:description}@@${3:id}' },
  { name: 'meaning|description', detail: 'The meaning (in the id) and the description for the translators', insert: '${1:meaning}|${2:description}' },
  { name: 'description', detail: 'What the message is, for the translators', insert: '${1:description}' },
  { name: '@@id', detail: 'The id of the message in the catalogs, instead of the digest of its text', insert: '@@${1:id}' }
];

/**
 * What the editor proposes where an attribute is being written (`editor.attributes`): `i18n` and, for each attribute the
 * element writes, `i18n.<attribute>`, when the element does not mark them yet; and, in the value of one of them, the syntax
 * `meaning|description@@id`.
 *
 * @param context - Where the attribute is being written.
 * @returns The proposals.
 */
export function completeI18nAttributes({ attribute, attributes }: ExtensionAttributeContext): ExtensionAttributeCompletion[] {
  if (attribute !== undefined) {
    return attribute === MARKER || attribute.startsWith(ATTRIBUTE_PREFIX) ? [...VALUES] : [];
  }

  const written = new Set(attributes.map(name => name.toLowerCase()));
  const completions = new Array<ExtensionAttributeCompletion>();
  if (!written.has(MARKER)) {
    completions.push({ name: MARKER, detail: 'Marks the content of the element as a message to translate' });
  }

  for (const name of written) {
    const marked = name.startsWith(NATIVE_PREFIX) ? name.slice(NATIVE_PREFIX.length) : name;
    // A name with a dot is a binding (`class.active`, `style.color`) or a marker, not an attribute with a text
    if (!marked.includes('.') && marked !== MARKER && !written.has(`${ATTRIBUTE_PREFIX}${marked}`) && !completions.some(({ name: proposed }) => proposed === `${ATTRIBUTE_PREFIX}${marked}`)) {
      completions.push({ name: `${ATTRIBUTE_PREFIX}${marked}`, detail: `Marks the attribute ${marked} as a message to translate`, insert: `${ATTRIBUTE_PREFIX}${marked}="$1"`, retrigger: true });
    }
  }

  return completions;
}
