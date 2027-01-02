import { TextDocument } from 'vscode-languageserver-textdocument';
import { createConnection, ProposedFeatures, TextDocuments } from 'vscode-languageserver/node';
import { XaendarLanguageServer } from '../server-handlers/server-handlers';

/**
 * Starts the language server of the Xaendar templates in this process, which ends with its connection.
 *
 * N.B. Deliberate: the transport is read from the arguments of the process (`--stdio`, `--node-ipc`…), not given as
 * streams. Only with `--stdio` among them does `vscode-languageserver` take `console.*` away from the standard output,
 * where a `console.log` of a compiler extension would break the protocol.
 */
export function startLanguageServer(): void {
  new XaendarLanguageServer(createConnection(ProposedFeatures.all), new TextDocuments(TextDocument)).listen();
}
