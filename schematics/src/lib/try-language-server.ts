import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import Module from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CompletionRequest, createProtocolConnection, DidChangeWatchedFilesNotification, DidOpenTextDocumentNotification, DocumentFormattingRequest, FileChangeType,
  InitializedNotification, InitializeRequest, LogMessageNotification, MessageType, type Position, PublishDiagnosticsNotification, StreamMessageReader, StreamMessageWriter, type Diagnostic
} from 'vscode-languageserver/node';

/**
 * How long the server has to answer everything, in milliseconds.
 */
const TIMEOUT = 60_000;

/**
 * The component of the project the server opens.
 */
const COMPONENT = `import { CustomElement, WebComponent } from '@xaendar/core';

@WebComponent({ selector: 'app-greeting', templateUrl: './greeting.xd.component.html' })
export class GreetingComponent extends CustomElement {
  public personName = 'Ada';
}
`;

/**
 * Its template: a member the component does not have, a member being written, and an indentation the formatter corrects.
 */
const TEMPLATE = '<div>\n<p>{missingMember}</p>\n<p>{person}</p>\n</div>\n';

/**
 * The compiler extension of the project, which declares a block, and the module it imports its keyword from.
 */
const EXTENSION = 'extension.mjs';
const EXTENSION_KEYWORD = 'keyword.mjs';

/**
 * Writes the compiler extension of the project.
 *
 * @param project - The folder of the project.
 * @param keyword - The keyword of its block, which is also the name its two modules share.
 */
function writeExtension(project: string, keyword: string): void {
  writeFileSync(join(project, EXTENSION_KEYWORD), `export const ${keyword} = '${keyword}';\n`);
  writeFileSync(join(project, EXTENSION), [
    `import { ${keyword} as keyword } from './${EXTENSION_KEYWORD}';`,
    'const noop = () => undefined;',
    'export default {',
    '  name: \'block\', apiVersion: 1, lexer: { blocks: [{ keyword }] },',
    '  typeCheck: { [keyword]: noop }, clientGenerator: { [keyword]: noop }, serverGenerator: { [keyword]: noop }',
    '};',
    ''
  ].join('\n'));
}

/**
 * Writes the project {@link tryLanguageServer} opens.
 *
 * @param project - Its folder, which exists.
 */
export function writeServerProject(project: string): void {
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }');
  writeFileSync(join(project, 'tsconfig.json'), '{ "compilerOptions": { "target": "esnext", "module": "esnext", "moduleResolution": "bundler", "strict": true }, "include": ["*.ts"] }');
  writeFileSync(join(project, 'greeting.xd.component.ts'), COMPONENT);
  writeFileSync(join(project, 'greeting.xd.component.html'), TEMPLATE);
  writeFileSync(join(project, 'xaendar.json'), `{ "compilerExtensions": ["./${EXTENSION}"] }`);
  writeExtension(project, 'shout');
}

/**
 * Opens a template in a language server and asks for what an editor does: the problems, the completions and the
 * formatting, each of which goes through code of its own, and what a compiler extension adds, before and after an update.
 *
 * @param project - The folder of the project, which {@link writeServerProject} wrote.
 * @param args - The program of the server and its arguments, run by this version of Node in the folder of the project.
 * @returns What the server answers wrongly, nothing when it works.
 */
export async function tryLanguageServer(project: string, args: readonly string[]): Promise<string[]> {
  const server = spawn(process.execPath, args, { cwd: project, stdio: ['pipe', 'pipe', 'inherit'] });
  const connection = createProtocolConnection(new StreamMessageReader(server.stdout), new StreamMessageWriter(server.stdin));
  let timer: NodeJS.Timeout | undefined;
  const stopped = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${TIMEOUT / 1000} seconds`)), TIMEOUT);
    server.on('error', reject);
    server.on('exit', code => reject(new Error(`the server ended with the code ${code}`)));
  });
  try {
    return await Promise.race([stopped, askServer()]);
  } finally {
    clearTimeout(timer);
    connection.dispose();
    server.kill();
  }

  /**
   * Sends the messages of an editor opening the template, and checks the answers.
   *
   * @returns What the server answers wrongly.
   */
  async function askServer(): Promise<string[]> {
    const uri = pathToFileURL(join(project, 'greeting.xd.component.html')).href;
    const problems: string[] = [];
    const diagnosed = new Promise<Diagnostic[]>(done => {
      connection.onNotification(PublishDiagnosticsNotification.type, ({ diagnostics }) => {
        if (diagnostics.length) {
          done(diagnostics);
        }
      });
    });
    // The errors of the handlers of the notifications, which have no answer to come back in
    connection.onNotification(LogMessageNotification.type, ({ message, type }) => {
      if (type === MessageType.Error) {
        problems.push(message);
      }
    });
    connection.listen();

    const rootUri = pathToFileURL(project).href;
    await connection.sendRequest(InitializeRequest.type, { processId: process.pid, rootUri, workspaceFolders: [{ uri: rootUri, name: 'project' }], capabilities: {} });
    await connection.sendNotification(InitializedNotification.type, {});
    await connection.sendNotification(DidOpenTextDocumentNotification.type, { textDocument: { uri, languageId: 'html', version: 1, text: TEMPLATE } });

    if (!await completes(uri, { line: 2, character: 10 }, 'personName')) {
      problems.push('the completions leave out the members of the component');
    }

    const edits = await connection.sendRequest(DocumentFormattingRequest.type, { textDocument: { uri }, options: { tabSize: 2, insertSpaces: true } });
    if (!edits?.length) {
      problems.push('the template is not formatted');
    }

    await checkExtension(problems);
    if (problems.length) {
      return problems;
    }

    const messages = (await diagnosed).map(({ message }) => typeof message === 'string' ? message : message.value);
    return messages.some(message => message.includes('missingMember')) ? [] : [`the unknown member is not reported, but: ${messages.join(', ')}`];
  }

  /**
   * Writes a block in another template, whose keywords the compiler extension gives, before and after its update.
   *
   * @param problems - Where to add what the server answers wrongly.
   */
  async function checkExtension(problems: string[]): Promise<void> {
    const uri = pathToFileURL(join(project, 'block.xd.component.html')).href;
    await connection.sendNotification(DidOpenTextDocumentNotification.type, { textDocument: { uri, languageId: 'html', version: 1, text: '@' } });
    if (!await completes(uri, { line: 0, character: 1 }, '@shout')) {
      problems.push('the completions leave out the block of the compiler extension');
    }

    // Before Node 22.15 the server keeps the old code of what an extension imports
    if ((Module as Partial<typeof Module>).registerHooks) {
      writeExtension(project, 'whisper');
      await connection.sendNotification(DidChangeWatchedFilesNotification.type, { changes: [{ uri: pathToFileURL(join(project, EXTENSION)).href, type: FileChangeType.Changed }] });
      if (!await completes(uri, { line: 0, character: 1 }, '@whisper')) {
        problems.push('the new code of the compiler extension is not loaded');
      }
    }
  }

  /**
   * Asks for the completions at a position of a template.
   *
   * @param uri - The template.
   * @param position - The position.
   * @param name - The completion expected.
   * @returns Whether it is among them.
   */
  async function completes(uri: string, position: Position, name: string): Promise<boolean> {
    const completions = await connection.sendRequest(CompletionRequest.type, { textDocument: { uri }, position });
    const items = Array.isArray(completions) ? completions : completions?.items ?? [];
    return items.some(({ label }) => label === name);
  }
}
