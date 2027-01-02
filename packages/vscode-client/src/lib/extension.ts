import { join } from 'node:path';
import { commands, type ExtensionContext, type LogOutputChannel, window, workspace } from 'vscode';
import { LanguageClient, type LanguageClientOptions, type ServerOptions, TransportKind } from 'vscode-languageclient/node';
import { TEMPLATE_LANGUAGE } from './constants/template-language.const';
import { registerHtmlFeatures } from './html-features/html-features';
import { registerTagClosing } from './tag-closing/tag-closing';
import { onceXaendarIsUsed } from './xaendar-files/xaendar-files';

/**
 * The client of the Xaendar language server, once it has started.
 */
let client: LanguageClient | null = null;

/**
 * The restart stopping the server, which a second call of the command waits for instead of starting another one.
 */
let restarting: Promise<void> | null = null;

/**
 * How long the client takes to end the process of a server it could not stop, in milliseconds: it waits two seconds first.
 */
const PROCESS_END = 2500;

/**
 * The end of the process of the last server that did not stop, which a window closed before would leave running.
 */
let ending: Promise<void> | null = null;

/**
 * Gives the templates the features of HTML, and starts the language server once the user trusts the workspace: it runs the
 * compiler extensions of the project. Without the trust nothing registered here may run code of the project.
 *
 * @param context - The context of the extension.
 */
export function activate(context: ExtensionContext): void {
  context.subscriptions.push(registerHtmlFeatures(), registerTagClosing());
  if (workspace.isTrusted) {
    waitForXaendar(context);
  } else {
    context.subscriptions.push(workspace.onDidGrantWorkspaceTrust(() => waitForXaendar(context)));
  }
}

/**
 * Starts the language server once the workspace uses Xaendar: in the other projects its process, more than 150 MB, would
 * have nothing to do.
 *
 * @param context - The context of the extension.
 */
function waitForXaendar(context: ExtensionContext): void {
  context.subscriptions.push(onceXaendarIsUsed(() => useXaendar(context)));
}

/**
 * Starts the first language server, with what outlives it: the command that starts another, shown only from now on, and
 * the log. A client disposes the log it creates, and with it the messages on what went wrong before a restart.
 *
 * @param context - The context of the extension.
 */
function useXaendar(context: ExtensionContext): void {
  const channel = window.createOutputChannel('Xaendar Language Server', { log: true });
  context.subscriptions.push(channel, commands.registerCommand('xaendar.restartLanguageServer', () => {
    restarting ??= restartServer(context, channel).finally(() => restarting = null);
    return restarting;
  }));
  commands.executeCommand('setContext', 'xaendar.serverStarted', true);
  startServer(context, channel);
}

/**
 * Stops the language server, whatever its state, and starts another.
 *
 * N.B. Deliberate: a new client, not `restart()` of the one there is, which starts nothing when the server does not answer
 * or is still starting. The new start is not awaited: with a server blocked meanwhile the command would do nothing any more.
 *
 * @param context - The context of the extension.
 * @param channel - The log of the servers.
 */
async function restartServer(context: ExtensionContext, channel: LogOutputChannel): Promise<void> {
  await stopServer(client!);
  startServer(context, channel);
}

/**
 * Stops a client and its language server.
 *
 * N.B. Deliberate: `dispose()`, not `stop()`, after which a client still starting would start its server again.
 *
 * @param client - The client.
 * @returns A promise resolving once the client is stopped.
 */
function stopServer(client: LanguageClient): Promise<void> {
  // Rejected for a server that does not answer or did not start, whose process the client ends a little later
  return client.dispose().catch(() => {
    ending = new Promise(resolve => setTimeout(resolve, PROCESS_END));
  });
}

/**
 * Starts the Xaendar language server, as a separate process, and its client.
 *
 * The client serves the templates of the components and the stylesheets, and synchronizes with the server the TypeScript files of the
 * components, so that the templates see their unsaved changes. The server asks the client to watch the files and the
 * folders it needs.
 *
 * @param context - The context of the extension.
 * @param channel - The log of the servers.
 */
function startServer(context: ExtensionContext, channel: LogOutputChannel): void {
  const serverModule = context.asAbsolutePath(join('server', 'server.cjs'));

  const serverOptions: ServerOptions = {
    run: {
      module: serverModule,
      transport: TransportKind.ipc
    },
    debug: {
      module: serverModule,
      transport: TransportKind.ipc,
      options: {
        execArgv: ['--nolazy', '--inspect=6009']
      }
    },
  };

  const clientOptions: LanguageClientOptions = {
    outputChannel: channel,
    // Only the files on disk: the copies of a diff (git:) or of the timeline would replace the text the server reads for them
    documentSelector: [
      { scheme: 'file', language: TEMPLATE_LANGUAGE },
      { scheme: 'file', language: 'typescript', pattern: '**/*.xd.component.ts' },
      // The design tokens they read, beside what VS Code itself gives a stylesheet
      { scheme: 'file', pattern: '**/*.{css,scss,sass,less,pcss,postcss,sss,styl,stylus}' }
    ]
  };

  client = new LanguageClient('xaendarLanguageServer', 'Xaendar Language Server', serverOptions, clientOptions);
  // The client itself tells a server that cannot start, in its log and in a notification
  client.start().catch(() => undefined);
}

/**
 * Stops the client and the language server, as the window closes. VS Code waits up to five seconds for it, then ends this
 * process, and with it what would end a server that does not answer.
 */
export async function deactivate(): Promise<void> {
  if (client) {
    await stopServer(client);
    await ending;
  }
}
