import { PLURAL_CATEGORIES } from '../../constants/plural-categories.constant';
import type { MessageSyntaxError } from '../../models/message-syntax-error/message-syntax-error.model';
import type { MessageChoice } from '../../types/message-choice.type';
import type { MessageNode } from '../../types/message-node.type';
import type { TranslationProblem } from '../../types/translation-problem.type';
import { parseMessage } from '../message-parser/message-parser.utils';

/**
 * A `=N` label of a plural: a number written as an integer or a decimal.
 */
const EXACT_LABEL = /^=\d+(?:\.\d+)?$/;

/**
 * A `#` that may stand for the count of a plural: not the one ending a name, `C#`.
 */
const COUNT_SIGN = /(?<![A-Za-z])#/;

/**
 * An apostrophe doubled as ICU writes it, after a letter or between a placeholder or an element and one: `c''è`,
 * `{name}''s`. Two apostrophes anywhere else are text, the sign of the inches or an empty string in some code.
 */
const DOUBLED_APOSTROPHE = /\p{L}''|[}>]''\p{L}/u;

/**
 * The names of the placeholders of a message, and its elements with the form they are written in, each from where it is
 * first written.
 */
type Usage = {
  readonly names: Map<string, number>;
  readonly elements: Map<string, { empty: boolean; count: number; column: number }>;
};

/**
 * Checks the translation of a message against its source, both in the format of the catalogs (see `parseMessage`), and
 * lists everything that is wrong with it, so that a translation a build cannot use is told with all its faults at once.
 * A translation:
 * - is written in the format of the catalogs;
 * - writes exactly the placeholders `{name}` of the source, which it may write in any order and any number of times
 *   (the name a plural or select selects on is allowed, never required, but a `#`, plain text here, never stands for the
 *   count of a plural);
 * - writes each element `<N>` of the source once, in the form of the source (`<N/>` when the source holds nothing there,
 *   a pair when it holds content), anywhere in the text and nested in any other: a translation moves the elements, never adds
 *   or drops one;
 * - is a plural or a select, selecting on the same name, when the source is one, with an `other` branch; a plural has
 *   branches `=N`, `zero`, `one`, `two`, `few`, `many` and `other`, the ones its language needs (`few` and `many` for Russian,
 *   which the source does not write), and a select the keys of the source and `other`. A branch of the source may be dropped,
 *   but a `=N` or a key the source does not write may not be added. A message with a plural or a select writes each element
 *   of the source in at least one branch, and each one at most once in a branch. A plain message holds no plural or select;
 * - doubles no apostrophe, as ICU asks for and some tools do: an apostrophe is plain text, which the page would show twice. A
 *   source writing two is not checked for it.
 *
 * @example
 * checkTranslation('Hello, {user}! <1>Open</1>', '<1>Apri</1>, {user}!'); // []
 * checkTranslation('Hello, {user}!', 'Ciao, {nome}!'); // unknown-placeholder {nome}, missing-placeholder {user}
 *
 * @param sourceMessage - The message of the template, as `extractMessages` writes it.
 * @param translation - The translation.
 * @returns The problems, none for a translation a build can use.
 */
export function checkTranslation(sourceMessage: string, translation: string): readonly TranslationProblem[] {
  let source: readonly MessageNode[];
  let target: readonly MessageNode[];
  try {
    source = parseMessage(sourceMessage);
  } catch (error) {
    return [{ kind: 'source', message: `The source message cannot be checked against: ${(error as MessageSyntaxError).message}` }];
  }

  try {
    target = parseMessage(translation);
  } catch (error) {
    const { message, column } = error as MessageSyntaxError;
    return [{ kind: 'syntax', message: message.replace('The message', 'The translation'), column }];
  }

  const sourceChoice = findChoice(source);
  const targetChoice = findChoice(target);
  const structure = checkStructure(sourceChoice, target, targetChoice);
  if (structure.length) {
    return structure;
  }

  const problems = new Array<TranslationProblem>();
  if (sourceChoice) {
    checkBranches(sourceChoice, targetChoice!, problems);
    if (sourceChoice.kind === 'plural' && !sourceMessage.includes('#')) {
      checkCountSign(targetChoice!, problems);
    }
  }

  const doubled = sourceMessage.includes("''") ? -1 : translation.search(DOUBLED_APOSTROPHE);
  if (doubled !== -1) {
    problems.push({ kind: 'doubled-apostrophe', message: "The translation writes '' for an apostrophe, which is plain text: write it once, the page shows both", column: doubled + 2 });
  }

  checkPlaceholders(sourceChoice ? sourceChoice.branches.map(({ nodes }) => nodes) : [source], targetChoice ? targetChoice.branches.map(({ nodes }) => nodes) : [target], targetChoice?.selector, problems);
  return problems;
}

/**
 * Finds the plural or select of a message: the one written at its top.
 *
 * @param nodes - The nodes of the message.
 * @returns The plural or select, `undefined` for a message with none.
 */
function findChoice(nodes: readonly MessageNode[]): MessageChoice | undefined {
  return nodes.find((node): node is MessageChoice => node.kind === 'plural' || node.kind === 'select');
}

/**
 * Checks that the translation has the shape of the source: a plain text, or the plural or select of the same kind alone.
 *
 * @param sourceChoice - The plural or select of the source, if any.
 * @param target - The nodes of the translation.
 * @param targetChoice - Its plural or select, if any.
 * @returns The problems, none when the shape is the one of the source.
 */
function checkStructure(sourceChoice: MessageChoice | undefined, target: readonly MessageNode[], targetChoice: MessageChoice | undefined): TranslationProblem[] {
  if (!sourceChoice) {
    return targetChoice ? [{ kind: 'structure', message: `The source is a text, which holds no plural or select: write the translation as a text too, a {${targetChoice.selector}, ${targetChoice.kind}, …} is the message of a @${targetChoice.kind} block`, column: targetChoice.column }] : [];
  }

  const example = `{${sourceChoice.selector}, ${sourceChoice.kind}, … other {…}}`;
  if (!targetChoice) {
    return [{ kind: 'structure', message: `The source is a ${sourceChoice.kind}: write the translation as one, ${example}` }];
  }

  const outside = target.find(node => node !== targetChoice && (node.kind !== 'text' || /[^ \t\n\f\r]/.test(node.value)));
  if (outside) {
    return [{ kind: 'structure', message: `The text of a ${sourceChoice.kind} is written between the braces of its branches: write nothing outside ${example}`, column: outside.column }];
  }

  if (targetChoice.kind !== sourceChoice.kind) {
    return [{ kind: 'structure', message: `The source is a ${sourceChoice.kind}, which the translation writes as a ${targetChoice.kind}: write ${example}`, column: targetChoice.column }];
  }

  if (targetChoice.selector !== sourceChoice.selector) {
    return [{ kind: 'selector', message: `The ${sourceChoice.kind} selects on {${sourceChoice.selector}}, not on {${targetChoice.selector}}: write ${example}`, column: targetChoice.column }];
  }

  return [];
}

/**
 * Checks the branches of the plural or select of a translation: the ones it writes are valid, none twice, and `other` is
 * there.
 *
 * @param source - The plural or select of the source.
 * @param target - The one of the translation, of the same kind and selecting on the same name.
 * @param problems - The problems found, which the new ones are added to.
 */
function checkBranches(source: MessageChoice, target: MessageChoice, problems: TranslationProblem[]): void {
  const plural = source.kind === 'plural';
  const hint = plural ? `: its branches are =N, ${PLURAL_CATEGORIES.join(', ')} and other, and the count is written {${source.selector}}, a # is plain text` : '';
  // What the source selects on, in the form it is compared in
  const known = new Set(source.branches.map(({ selector }) => normalize(selector, plural)));
  const written = new Set<string>();
  for (let i = 0; i < target.branches.length; i++) {
    const { selector, column } = target.branches[i];
    const key = normalize(selector, plural);
    if (plural && selector.startsWith('=') && !EXACT_LABEL.test(selector)) {
      problems.push({ kind: 'unknown-branch', message: `"${selector}" is not a number: write =0 or =1${hint}`, column });
    } else if (plural && !selector.startsWith('=') && key !== 'other' && !PLURAL_CATEGORIES.includes(selector)) {
      problems.push({ kind: 'unknown-branch', message: `"${selector}" is not a plural category${hint}`, column });
    } else if (key !== 'other' && plural && selector.startsWith('=') && !known.has(key)) {
      problems.push({ kind: 'unknown-branch', message: `The source writes no ${selector}: a translation may drop the exact values of the source, not add one${hint}`, column });
    } else if (!plural && key !== 'other' && !known.has(key)) {
      problems.push({ kind: 'unknown-branch', message: `The source writes no key "${selector}": a translation may drop the keys of the source, not add one: other selects the rest`, column });
    } else if (written.has(key)) {
      problems.push({ kind: 'duplicate-branch', message: `${selector} is written twice: write each branch once`, column });
    }

    written.add(key);
  }

  if (!written.has('other')) {
    problems.push({ kind: 'missing-other', message: `The ${source.kind} has no other branch, which selects what no other does: add other {…}${hint}`, column: target.column });
  }
}

/**
 * Reports the branches of a plural that write the count as ICU does, with a `#`, which the page would show as it is. A branch
 * writing the placeholder of the count too means its `#` as text.
 *
 * @param target - The plural of the translation, whose source writes no `#`.
 * @param problems - The problems found, which the new ones are added to.
 */
function checkCountSign({ selector: count, branches }: MessageChoice, problems: TranslationProblem[]): void {
  for (let i = 0; i < branches.length; i++) {
    const { selector, nodes, column } = branches[i];
    if (writesCountSign(nodes) && !collect([nodes]).names.has(count)) {
      problems.push({ kind: 'missing-placeholder', message: `The branch ${selector} writes a #, which is plain text: write {${count}} for the count`, column });
    }
  }
}

/**
 * Tells whether some nodes write a `#` that may stand for the count: one right before a placeholder, `#{id}`, is the sign of
 * a number, and one after a letter ends a name, `C#`, valid texts that no escape could tell apart.
 *
 * @param nodes - The nodes.
 * @returns Whether one of them, or of what an element holds, does.
 */
function writesCountSign(nodes: readonly MessageNode[]): boolean {
  return nodes.some((node, index) => node.kind === 'element'
    ? writesCountSign(node.children)
    : node.kind === 'text' && COUNT_SIGN.test(nodes[index + 1]?.kind === 'argument' ? node.value.slice(0, -1) : node.value));
}

/**
 * Gives the form a branch label is compared in: the `=N` of a plural by the number it writes (`=1.0` is `=1`), any other as
 * written.
 *
 * @param selector - The label.
 * @param plural - Whether the label is one of a plural.
 * @returns The label to compare.
 */
function normalize(selector: string, plural: boolean): string {
  return plural && EXACT_LABEL.test(selector) ? `=${Number(selector.slice(1))}` : selector;
}

/**
 * Checks the placeholders and the elements of the translation against the ones of the source: no other, none missing, each
 * element once in each message or branch, in its form.
 *
 * @param sourceContents - The nodes of the source message, or of each branch of its plural or select.
 * @param targetContents - The same for the translation.
 * @param selector - The name the translation selects on, which it may write whether the source does or not.
 * @param problems - The problems found, which the new ones are added to.
 */
function checkPlaceholders(sourceContents: ReadonlyArray<readonly MessageNode[]>, targetContents: ReadonlyArray<readonly MessageNode[]>, selector: string | undefined, problems: TranslationProblem[]): void {
  const source = collect(sourceContents);
  const used = collect(targetContents);
  const reported = new Set<string>();
  const report = (problem: TranslationProblem, key: string): void => {
    if (!reported.has(key)) {
      reported.add(key);
      problems.push(problem);
    }
  };

  for (const { names, elements } of targetContents.map(nodes => collect([nodes]))) {
    for (const [name, column] of names) {
      if (name !== selector && !source.names.has(name)) {
        report({ kind: 'unknown-placeholder', message: `{${name}} is no placeholder of the source${listNames(source.names)}: a translation writes the ones the source does`, column }, `name:${name}`);
      }
    }

    for (const [name, { empty, count, column }] of elements) {
      const original = source.elements.get(name);
      if (!original) {
        report({ kind: 'unknown-element', message: `<${name}> is no element of the source${listElements(source.elements)}: a translation moves the elements of the source, it adds none`, column }, `element:${name}`);
      } else if (original.empty !== empty) {
        report({ kind: 'element-form', message: original.empty ? `<${name}> holds nothing in the source: write <${name}/>` : `<${name}> holds content in the source: write <${name}>…</${name}>, which the translation of that content goes in`, column }, `form:${name}`);
      } else if (count > 1) {
        report({ kind: 'repeated-element', message: `<${name}> is written ${count} times where the source writes it once: an element is moved, never copied`, column }, `repeated:${name}`);
      }
    }
  }

  for (const name of source.names.keys()) {
    if (!used.names.has(name) && name !== selector) {
      report({ kind: 'missing-placeholder', message: `The translation does not write {${name}}, which the source does: write it where it belongs` }, `missing:${name}`);
    }
  }

  for (const [name, { empty }] of source.elements) {
    if (!used.elements.has(name)) {
      report({ kind: 'missing-element', message: `The translation does not write <${name}${empty ? '/' : `>…</${name}`}>, which the source does: write it where it belongs` }, `missing-element:${name}`);
    }
  }
}

/**
 * Collects the placeholders and the elements of some messages, the elements counted in each one.
 *
 * @param contents - The nodes of each message.
 * @returns What the nodes write, from the first one that writes it.
 */
function collect(contents: ReadonlyArray<readonly MessageNode[]>): Usage {
  const usage: Usage = { names: new Map(), elements: new Map() };
  for (let i = 0; i < contents.length; i++) {
    scan(contents[i], usage);
  }

  return usage;
}

/**
 * Adds what some nodes write to the usage.
 *
 * @param nodes - The nodes.
 * @param usage - What the nodes written before write.
 */
function scan(nodes: readonly MessageNode[], usage: Usage): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind === 'argument') {
      if (!usage.names.has(node.name)) {
        usage.names.set(node.name, node.column);
      }
    } else if (node.kind === 'element') {
      const entry = usage.elements.get(node.name);
      if (entry) {
        entry.count++;
      } else {
        usage.elements.set(node.name, { empty: node.empty, count: 1, column: node.column });
      }

      scan(node.children, usage);
    }
  }
}

/**
 * Lists the placeholders of the source for a message naming them.
 *
 * @param names - The names.
 * @returns The list between parentheses, empty when the source has none.
 */
function listNames(names: ReadonlyMap<string, number>): string {
  return names.size ? ` (${[...names.keys()].map(name => `{${name}}`).join(', ')})` : ' (it has none)';
}

/**
 * Lists the elements of the source for a message naming them.
 *
 * @param elements - The elements.
 * @returns The list between parentheses, empty when the source has none.
 */
function listElements(elements: ReadonlyMap<string, unknown>): string {
  return elements.size ? ` (${[...elements.keys()].map(name => `<${name}>`).join(', ')})` : ' (it has none)';
}
