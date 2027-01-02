import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import { TEMPLATE_LANGUAGE } from './constants/template-language.const';

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  dispose: vi.fn(),
  registerCommand: vi.fn(),
  executeCommand: vi.fn(),
  createOutputChannel: vi.fn(),
  LanguageClient: vi.fn(),
  onceXaendarIsUsed: vi.fn(),
  workspace: { isTrusted: true, onDidGrantWorkspaceTrust: vi.fn() }
}));

vi.mock('vscode', () => ({
  commands: { registerCommand: mocks.registerCommand, executeCommand: mocks.executeCommand },
  window: { createOutputChannel: mocks.createOutputChannel },
  workspace: mocks.workspace
}));

vi.mock('vscode-languageclient/node', () => ({
  TransportKind: { ipc: 1 },
  LanguageClient: mocks.LanguageClient.mockImplementation(function () {
    return { start: mocks.start, dispose: mocks.dispose };
  })
}));

vi.mock('./html-features/html-features', () => ({ registerHtmlFeatures: () => 'html features' }));
vi.mock('./tag-closing/tag-closing', () => ({ registerTagClosing: () => 'tag closing' }));
vi.mock('./xaendar-files/xaendar-files', () => ({ onceXaendarIsUsed: mocks.onceXaendarIsUsed }));

const context = { asAbsolutePath: (path: string) => `/extension/${path.replace(/\\/g, '/')}`, subscriptions: [] } as unknown as ExtensionContext;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  context.subscriptions.length = 0;
  mocks.workspace.isTrusted = true;
  mocks.start.mockResolvedValue(undefined);
  mocks.dispose.mockResolvedValue(undefined);
  mocks.registerCommand.mockReturnValue('command');
  mocks.createOutputChannel.mockReturnValue('log');
  mocks.onceXaendarIsUsed.mockImplementation((start: () => void) => {
    start();
    return 'waiting';
  });
});

/**
 * Starts the extension in a workspace using Xaendar.
 *
 * @returns The command that restarts the language server, and what deactivates the extension.
 */
async function start(): Promise<{ restart: () => Promise<void>, deactivate: () => Promise<void> }> {
  const { activate, deactivate } = await import('./extension');
  activate(context);
  return { restart: mocks.registerCommand.mock.calls[0][1], deactivate };
}

describe('extension', () => {
  it('starts the language server and the client serving the templates and the component files', async () => {
    const { activate } = await import('./extension');

    activate(context);

    const [id, name, serverOptions, clientOptions] = mocks.LanguageClient.mock.calls[0];
    expect([id, name]).toEqual(['xaendarLanguageServer', 'Xaendar Language Server']);
    expect(serverOptions).toEqual({
      run: { module: '/extension/server/server.cjs', transport: 1 },
      debug: { module: '/extension/server/server.cjs', transport: 1, options: { execArgv: ['--nolazy', '--inspect=6009'] } }
    });
    expect(clientOptions.documentSelector).toEqual([
      { scheme: 'file', language: 'xaendar-template' },
      { scheme: 'file', language: 'typescript', pattern: '**/*.xd.component.ts' },
      { scheme: 'file', pattern: '**/*.{css,scss,sass,less,pcss,postcss,sss,styl,stylus}' }
    ]);
    expect(clientOptions.synchronize).toBeUndefined();
    expect(mocks.createOutputChannel).toHaveBeenCalledWith('Xaendar Language Server', { log: true });
    expect(clientOptions.outputChannel).toBe('log');
    expect(mocks.start).toHaveBeenCalled();
  });

  it('starts no server, and stops none, while the workspace does not use Xaendar', async () => {
    mocks.onceXaendarIsUsed.mockImplementation(() => 'waiting');
    const { activate, deactivate } = await import('./extension');

    activate(context);

    expect(mocks.LanguageClient).not.toHaveBeenCalled();
    expect(mocks.registerCommand).not.toHaveBeenCalled();
    expect(mocks.executeCommand).not.toHaveBeenCalled();
    await deactivate();
    expect(mocks.dispose).not.toHaveBeenCalled();
  });

  it('gives the command that restarts the server, shown once the server starts', async () => {
    const { contributes } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf-8'));
    const [{ command, enablement }] = contributes.commands;

    await start();

    expect(mocks.registerCommand).toHaveBeenCalledExactlyOnceWith(command, expect.any(Function));
    expect(mocks.executeCommand).toHaveBeenCalledExactlyOnceWith('setContext', enablement, true);
  });

  it('restarts the server with a new client writing in the same log, which deactivate stops', async () => {
    const { restart, deactivate } = await start();
    const last = { start: vi.fn().mockResolvedValue(undefined), dispose: vi.fn().mockResolvedValue(undefined) };
    mocks.LanguageClient.mockImplementationOnce(function () {
      return last;
    });

    await restart();
    await deactivate();

    expect(mocks.dispose).toHaveBeenCalledOnce();
    expect(mocks.LanguageClient).toHaveBeenCalledTimes(2);
    expect(mocks.LanguageClient.mock.calls[1][3].outputChannel).toBe('log');
    expect(mocks.createOutputChannel).toHaveBeenCalledOnce();
    expect(last.start).toHaveBeenCalledOnce();
    expect(last.dispose).toHaveBeenCalledOnce();
  });

  it('starts another server when the one there is does not stop, or the new one does not start', async () => {
    mocks.dispose.mockRejectedValue(new Error('Stopping the server timed out'));
    const { restart } = await start();
    mocks.start.mockRejectedValue(new Error('no server'));

    await expect(restart()).resolves.toBeUndefined();

    expect(mocks.start).toHaveBeenCalledTimes(2);
  });

  it('restarts once for two quick calls, and again when a server is blocked while it starts', async () => {
    mocks.start.mockReturnValue(new Promise(() => undefined));
    const { restart } = await start();

    await Promise.all([restart(), restart()]);
    expect(mocks.LanguageClient).toHaveBeenCalledTimes(2);

    await restart();
    expect(mocks.LanguageClient).toHaveBeenCalledTimes(3);
  });

  it('starts the server of a folder not trusted once it is, giving its templates the features of HTML meanwhile', async () => {
    mocks.workspace.isTrusted = false;
    mocks.workspace.onDidGrantWorkspaceTrust.mockReturnValue('waiting for the trust');
    const { activate } = await import('./extension');

    activate(context);

    expect(context.subscriptions).toEqual(['html features', 'tag closing', 'waiting for the trust']);
    expect(mocks.onceXaendarIsUsed).not.toHaveBeenCalled();
    expect(mocks.LanguageClient).not.toHaveBeenCalled();

    const [granted] = mocks.workspace.onDidGrantWorkspaceTrust.mock.calls[0];
    granted();

    expect(mocks.start).toHaveBeenCalledOnce();
    expect(context.subscriptions).toContain('waiting');
  });

  it('declares that a folder not trusted limits it, instead of turning it off', () => {
    const { capabilities } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf-8'));

    expect(capabilities.untrustedWorkspaces.supported).toBe('limited');
  });

  it('leaves no promise rejected when the server cannot start, which the client tells', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    // Not through a mock, which would handle the rejection to record it
    mocks.LanguageClient.mockImplementationOnce(function () {
      return { start: () => Promise.reject(new Error('no server')) };
    });
    const { activate } = await import('./extension');

    activate(context);
    await new Promise(resolve => setImmediate(resolve));
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
  });

  it('gives the templates the features of HTML', async () => {
    const { activate } = await import('./extension');

    activate(context);

    expect(context.subscriptions).toEqual(['html features', 'tag closing', 'log', 'command', 'waiting']);
  });

  it('declares the language of the templates, formatted by the extension, and changes no setting of HTML', () => {
    const { activationEvents, contributes } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf-8'));

    expect(contributes.languages[0]).toMatchObject({ id: TEMPLATE_LANGUAGE, filenamePatterns: ['*.xd.component.html'] });
    expect(contributes.grammars[0].language).toBe(TEMPLATE_LANGUAGE);
    expect(contributes.configurationDefaults[`[${TEMPLATE_LANGUAGE}]`]).toEqual({
      'editor.defaultFormatter': 'xaendar.language-service',
      // As VS Code sets it for HTML, whose completions the templates have
      'editor.suggest.insertMode': 'replace'
    });
    expect(Object.keys(contributes.configurationDefaults).filter(key => key.startsWith('html.') || key === '[html]')).toEqual([]);
    expect(activationEvents).toContain(`onLanguage:${TEMPLATE_LANGUAGE}`);
  });

  it('gives its own colors only to the themes whose name tells whether they are dark or light, the same scopes in both', () => {
    const { contributes } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf-8'));
    const themes: Record<string, { textMateRules: { scope: string[] }[] }> = contributes.configurationDefaults['editor.tokenColorCustomizations'];
    const [dark, light] = Object.values(themes).map(({ textMateRules }) => textMateRules.map(({ scope }) => scope));

    expect(Object.keys(themes)).toEqual(['[*Dark*]', '[*Light*]']);
    expect(dark).toEqual(light);
  });

  it('stops the client once deactivated, doing nothing if it never started', async () => {
    const { activate, deactivate } = await import('./extension');

    await deactivate();
    expect(mocks.dispose).not.toHaveBeenCalled();

    activate(context);
    await deactivate();
    expect(mocks.dispose).toHaveBeenCalledOnce();
  });

  it('once deactivated waits for the process of a server that did not stop, also one the command replaced', async () => {
    vi.useFakeTimers();
    const { restart, deactivate } = await start();
    mocks.dispose.mockRejectedValueOnce(new Error('Stopping the server timed out'));
    await restart();
    const deactivated = vi.fn();

    deactivate().then(deactivated);
    await vi.advanceTimersByTimeAsync(2000);
    expect(deactivated).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);
    expect(deactivated).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
