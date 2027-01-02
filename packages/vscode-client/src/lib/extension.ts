import { join } from 'node:path';
import { type ExtensionContext, workspace } from 'vscode';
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
  context.subscriptions.push(onceXaendarIsUsed(() => startServer(context)));
}

/**
 * Starts the Xaendar language server, as a separate process, and its client.
 *
 * The client serves the templates of the components and the stylesheets, and synchronizes with the server the TypeScript files of the
 * components, so that the templates see their unsaved changes. The server asks the client to watch the files and the
 * folders it needs.
 *
 * @param context - The context of the extension.
 */
function startServer(context: ExtensionContext): void {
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
 * Stops the client and the language server.
 *
 * @returns A promise resolving once the client is stopped, `undefined` if it never started.
 */
export function deactivate(): Promise<void> | undefined {
  return client?.stop();
}
