import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, wait } from './assert.mjs';
import { readMemory } from './measure.mjs';
import { PACKAGES, start } from './project.mjs';

/**
 * The language server the VS Code extension carries.
 */
const SERVER = join(PACKAGES, 'vscode-client/server/server.cjs');

/**
 * How long an answer may take, in milliseconds: some seconds on a machine that has much else to do.
 */
const LIMIT = 45_000;

/**
 * The megabytes the server may take, some times what it needs, before it is stopped: a file that never ends, read by a
 * server without its protections, would fill the memory of the machine.
 */
const MEMORY_LIMIT = 1500;

/**
 * Reads what a program took of the processor since it started.
 *
 * @param pid - The id of its process.
 * @returns The seconds, 0 where the system does not tell them.
 */
async function readProcessorTime(pid) {
  const status = await readFile(`/proc/${pid}/stat`, 'utf-8').catch(() => '');
  // The name of the program, between parentheses, may hold spaces; the times are in hundredths of a second
  const fields = status.slice(status.lastIndexOf(')') + 2).split(' ');
  return (Number(fields[11] ?? 0) + Number(fields[12] ?? 0)) / 100;
}

/**
 * Finds a place of a text as an editor tells it.
 *
 * @param text - The text.
 * @param at - The place.
 * @returns Its line and its character in the line.
 */
function findPosition(text, at) {
  const before = text.slice(0, at).split('\n');
  return { line: before.length - 1, character: before.at(-1).length };
}

/**
 * Starts the language server as an editor does, and talks to it.
 *
 * @param folder - The folder opened.
 * @returns What an editor does with a template, and how to stop the server.
 */
export async function openEditor(folder) {
  const program = await start([SERVER, '--stdio'], { cwd: folder });
  const guard = setInterval(async () => {
    if (await readMemory(program.child.pid) > MEMORY_LIMIT) {
      program.stop();
    }
  }, 50);
  program.child.on('exit', () => clearInterval(guard));
  const answers = new Map();
  const problems = new Map();
  let received = Buffer.alloc(0);
  let lastId = 0;
  const send = message => {
    const body = JSON.stringify({ jsonrpc: '2.0', ...message });
    program.child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  };
  const ask = (method, params) => new Promise(resolve => {
    lastId++;
    answers.set(lastId, resolve);
    send({ id: lastId, method, params });
  });
  program.child.stdout.on('data', data => {
    received = Buffer.concat([received, data]);
    for (let end = received.indexOf('\r\n\r\n'); end !== -1; end = received.indexOf('\r\n\r\n')) {
      const start = end + 4;
      const length = Number(/Content-Length: (\d+)/i.exec(received.toString('latin1', 0, end))[1]);
      if (received.length < start + length) {
        return;
      }

      const { id, method, params, result } = JSON.parse(received.toString('utf-8', start, start + length));
      received = received.subarray(start + length);
      if (method === undefined) {
        answers.get(id)?.(result);
      } else if (method === 'textDocument/publishDiagnostics') {
        problems.get(params.uri)?.(params.diagnostics.map(({ message }) => message).join('\n'));
      } else if (id !== undefined) {
        // What the server asks the editor: nothing is configured
        send({ id, result: method === 'workspace/configuration' ? [null] : null });
      }
    }
  });

  // What waits for an answer goes on without it when the server ends, or takes too long
  const ended = new Promise(resolve => program.child.on('exit', () => resolve(undefined)));
  const within = (answer, ms) => Promise.race([answer, ended, wait(ms).then(() => undefined)]);
  const uri = pathToFileURL(folder).href;
  const started = await within(ask('initialize', { processId: process.pid, rootUri: uri, capabilities: {}, workspaceFolders: [{ uri, name: 'opened' }] }), LIMIT);
  expect(started, `The language server does not start:\n${program.output.slice(-1000)}`);
  send({ method: 'initialized', params: {} });
  const open = (path, text) => send({ method: 'textDocument/didOpen', params: { textDocument: { uri: pathToFileURL(path).href, languageId: 'html', version: 1, text } } });
  return {
    open,

    /**
     * Opens a template and shows the hover of a place of it.
     *
     * @param path - The path of the template.
     * @param text - Its text.
     * @param at - The place, in the text.
     * @returns The hover, `undefined` when the server does not answer.
     */
    hover(path, text, at) {
      open(path, text);
      const answer = ask('textDocument/hover', { textDocument: { uri: pathToFileURL(path).href }, position: findPosition(text, at) });
      return within(answer.then(result => result?.contents.value ?? ''), LIMIT);
    },

    /**
     * Opens a template and asks what can be written at its end.
     *
     * @param path - The path of the template.
     * @param text - Its text.
     * @returns Whether the server answers.
     */
    complete(path, text) {
      open(path, text);
      const answer = ask('textDocument/completion', { textDocument: { uri: pathToFileURL(path).href }, position: findPosition(text, text.length) });
      return within(answer.then(() => true), LIMIT);
    },

    /**
     * Opens a template and shows its errors.
     *
     * @param path - The path of the template.
     * @param text - Its text.
     * @returns The errors, `undefined` when the server does not tell them.
     */
    errors(path, text) {
      const answer = new Promise(resolve => problems.set(pathToFileURL(path).href, resolve));
      open(path, text);
      return within(answer, LIMIT);
    },

    /**
     * Tells what the server took of the processor since it started.
     *
     * @returns The seconds, 0 where the system does not tell them.
     */
    time: () => readProcessorTime(program.child.pid),

    /**
     * Waits until the server has nothing left to do, which the system tells on Linux alone: at rest for some seconds in a
     * row, since on a busy machine a program at work may wait for the processor for a whole one.
     *
     * @returns Whether it came to rest.
     */
    async rest() {
      const deadline = performance.now() + LIMIT;
      let before = await readProcessorTime(program.child.pid);
      let quiet = 0;
      while (quiet < 3 && performance.now() < deadline) {
        await wait(1000);
        const now = await readProcessorTime(program.child.pid);
        quiet = now - before < 0.05 ? quiet + 1 : 0;
        before = now;
      }

      return quiet === 3;
    },
    stop: program.stop
  };
}
