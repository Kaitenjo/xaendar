import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CompletionRequest, createProtocolConnection, DidOpenTextDocumentNotification, DocumentFormattingRequest, InitializedNotification, InitializeRequest,
  LogMessageNotification, MessageType, PublishDiagnosticsNotification, StreamMessageReader, StreamMessageWriter, type Diagnostic
} from 'vscode-languageserver/node';

/**
 * The language server the build puts in the VS Code extension, from the `schematics` folder this script runs from. The
 * one of the Claude plugin is built from the same sources, for the same versions of Node.
 */
const SERVER = '../dist/@xaendar/vscode-client/server/server.cjs';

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
 * Opens a template in a language server and asks for what an editor does: the problems, the completions and the
 * formatting, each of which goes through code of its own.
 *
 * @param project - The folder of the project of the template.
 * @returns What the server answers wrongly, nothing when it works.
 */
async function tryServer(project: string): Promise<string[]> {
  const server = spawn(process.execPath, [resolve(SERVER), '--stdio'], { cwd: project, stdio: ['pipe', 'pipe', 'inherit'] });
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

    const completions = await connection.sendRequest(CompletionRequest.type, { textDocument: { uri }, position: { line: 2, character: 10 } });
    const items = Array.isArray(completions) ? completions : completions?.items ?? [];
    if (!items.some(({ label }) => label === 'personName')) {
      problems.push('the completions leave out the members of the component');
    }

    const edits = await connection.sendRequest(DocumentFormattingRequest.type, { textDocument: { uri }, options: { tabSize: 2, insertSpaces: true } });
    if (!edits?.length) {
      problems.push('the template is not formatted');
    }

    if (problems.length) {
      return problems;
    }

    const messages = (await diagnosed).map(({ message }) => typeof message === 'string' ? message : message.value);
    return messages.some(message => message.includes('missingMember')) ? [] : [`the unknown member is not reported, but: ${messages.join(', ')}`];
  }
}

/**
 * Tries the language server of the VS Code extension on the Node running this script. The editor starts it on its own
 * Node, which is older than the one the repository is developed on, and only a run finds a method missing there: the
 * bundle holds packages whose code TypeScript does not check against that version.
 *
 * Exits the process with code `1` when the server does not work.
 */
async function checkLanguageServer(): Promise<void> {
  if (!existsSync(SERVER)) {
    console.error('❌ The language server is not built. Please run: npm run build:projects');
    process.exit(1);
  }

  const project = mkdtempSync(join(tmpdir(), 'xaendar-server-'));
  writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }');
  writeFileSync(join(project, 'tsconfig.json'), '{ "compilerOptions": { "target": "esnext", "module": "esnext", "moduleResolution": "bundler", "strict": true }, "include": ["*.ts"] }');
  writeFileSync(join(project, 'greeting.xd.component.ts'), COMPONENT);
  writeFileSync(join(project, 'greeting.xd.component.html'), TEMPLATE);
  const problems = await tryServer(project).catch((error: Error) => [error.message]);
  rmSync(project, { recursive: true, force: true });
  if (problems.length) {
    console.error(`❌ The language server does not work on Node ${process.versions.node}:\n   ${problems.join('\n   ')}`);
    process.exit(1);
  }

  console.log(`✅ The language server works on Node ${process.versions.node}`);
}

checkLanguageServer();
