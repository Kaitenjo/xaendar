import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `logger.ts`, an abstract class used as a token, shown by the "Tokens" page.
 */
export const ABSTRACT_TOKEN: SourceFile = {
  name: 'logger.ts',
  lang: 'ts',
  code: `/**
 * The token of the loggers: an abstract class, since an interface does not exist at run time.
 */
export abstract class Logger {
  public abstract log(message: string): void;
}

export class ConsoleLogger extends Logger {
  public log(message: string): void {
    console.log(message);
  }
}

// Given with { token: Logger, class: ConsoleLogger }, injected with @Inject(Logger): typed as Logger`
};
