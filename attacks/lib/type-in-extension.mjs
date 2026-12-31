import { readFile } from 'node:fs/promises';
import Module, { createRequire } from 'node:module';

/*
  Loads the VS Code extension as VS Code does, in a process of its own, and types the last character of the templates of a
  file, `{ [name]: template }`. Writes for each one, as soon as it is answered, the milliseconds of processor it took and
  what the extension adds after the cursor.
*/

/**
 * The parts of VS Code the closing of the tags uses.
 */
class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }

  translate(lines, characters) {
    return new Position(this.line + lines, this.character + characters);
  }
}

class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = new Position(startLine, startCharacter);
    this.end = new Position(endLine, endCharacter);
  }
}

class SnippetString {
  value = '';

  appendTabstop() {
    return this;
  }

  appendText(text) {
    this.value += text;
    return this;
  }
}

/**
 * Any other part of VS Code: a class to extend, a function to call, an object with any member.
 */
const anything = new Proxy(class {}, {
  get: (target, key) => key in target || typeof key === 'symbol' || key === 'then' ? target[key] : anything,
  apply: () => anything
});

const listeners = [];
const window = { activeTextEditor: undefined };
const workspace = {
  onDidChangeTextDocument: listener => listeners.push(listener),
  getConfiguration: () => ({ get: (_name, value) => value }),
  // A window without a folder: the language server is not started
  workspaceFolders: undefined,
  textDocuments: []
};
const withAnything = members => new Proxy(members, { get: (target, key) => key in target ? target[key] : anything });
const vscode = withAnything({ Position, Range, SnippetString, window: withAnything(window), workspace: withAnything(workspace) });

const load = Module._load;
Module._load = (request, ...rest) => request === 'vscode' ? vscode : load(request, ...rest);

const [extension, templates] = process.argv.slice(2);
createRequire(import.meta.url)(extension).activate({ subscriptions: [], asAbsolutePath: path => path });

for (const [name, text] of Object.entries(JSON.parse(await readFile(templates, 'utf-8')))) {
  const document = { languageId: 'xaendar-template', getText: range => text.slice(0, range.end.character), lineAt: () => ({ text }) };
  let added = '';
  window.activeTextEditor = { document, insertSnippet: ({ value }) => added = value };
  const start = new Position(0, text.length - 1);
  const before = process.cpuUsage();
  listeners.forEach(listener => listener({ document, contentChanges: [{ text: text.at(-1), rangeLength: 0, range: { start } }] }));
  const { user, system } = process.cpuUsage(before);
  console.log(JSON.stringify({ name, ms: Math.round((user + system) / 1000), added }));
}

process.exit();
