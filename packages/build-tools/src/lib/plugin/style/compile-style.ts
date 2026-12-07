import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { StyleCompileResult } from '../../types/style-compile-result.type';
import type { StyleCompiler } from '../../types/style-compiler.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { compileLess } from './less/less.utils';
import { compileSass } from './sass/sass.utils';

/**
 * The compilers of the supported stylesheet formats. Sass and Less come from packages the project installs
 * only when it uses them, loaded on the first stylesheet that needs them.
 */
const styleCompilers: StyleCompiler[] = [
  {
    supports: (filePath) => extname(filePath) === '.css',
    compile: async (entryPath, host) => ({
      cssText: host.readFile(entryPath),
      dependencyPaths: [entryPath]
    })
  },
  {
    supports: (filePath) => ['.scss', '.sass'].includes(extname(filePath)),
    compile: compileSass
  },
  {
    supports: (filePath) => extname(filePath) === '.less',
    compile: compileLess
  }
];

/**
 * Compiles a style entry file into plain CSS and returns every file path the
 * owning component should watch: the entry, and for Sass and Less every file it imports.
 *
 * @param entryPath - Absolute path of the stylesheet.
 * @param host - Compiler host used to read the stylesheet.
 * @returns The CSS without comments, `undefined` if the stylesheet could not be read, and the files it was built from.
 * @throws If the extension of the stylesheet is not supported, its preprocessor is not installed, or it does not compile.
 */
export async function compileStyle(entryPath: string, host: NodeCompilerHost): Promise<StyleCompileResult> {
  const compiler = styleCompilers.find((item) => item.supports(entryPath));
  if (!compiler) {
    throw new Error(`Unsupported stylesheet extension "${extname(entryPath) || '(none)'}" for ${entryPath}.`);
  }

  const result = await compiler.compile(entryPath, host);
  result.cssText = normalizeCss(result.cssText);
  return result;
}

/**
 * Finds the file the error of a stylesheet failing to compile points at, the stylesheet or a file it imports: the URL of
 * the span of a Sass error, the file name of a Less one.
 *
 * @param error - The error `compileStyle` threw.
 * @returns The path of the file, `undefined` when the error names none.
 */
export function findStyleErrorFile(error: unknown): string | undefined {
  const { span, filename } = (error ?? {}) as { span?: { url?: URL }, filename?: unknown };
  if (span?.url?.protocol === 'file:') {
    return toPosixPath(fileURLToPath(span.url));
  }

  return typeof filename === 'string' ? toPosixPath(filename) : undefined;
}

/**
 * Removes the comments of a stylesheet and trims it.
 *
 * @param css - The stylesheet, `undefined` if it could not be read.
 * @returns The normalized stylesheet, `undefined` if it could not be read.
 */
function normalizeCss(css: string | undefined): string | undefined {
  return css && stripCssComments(css).trim();
}

/**
 * A character of a name in CSS: a name going on before `url(` (`my-url(`) makes a function of it, not a URL.
 */
const NAME_CHAR = /[\w\-\u0080-\uffff]/;

/**
 * The line breaks of CSS, ending a string never closed.
 */
const LINE_BREAKS = '\n\r\f';

/**
 * The whitespace of CSS, which may precede the argument of a `url(`.
 */
const WHITESPACE = ' \t\n\r\f';

/**
 * Removes the block comments (`/* ... *\/`) of a stylesheet, read as the tokenizer of CSS reads them: a string
 * (`content: "/*"`), up to its closing quote or the end of its line, and an unquoted URL (`url(a/*b)`), up to its `)`,
 * hold none. A comment never closed runs to the end of the stylesheet.
 *
 * @param css - The stylesheet.
 * @returns The stylesheet without comments.
 */
function stripCssComments(css: string): string {
  let stripped = '';
  let kept = 0;
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (char === '\\') {
      // An escape: the next character is part of a name
      i++;
    } else if (char === '"' || char === '\'') {
      i = skipString(css, i + 1, char);
    } else if (char === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      stripped += css.slice(kept, i);
      kept = end === -1 ? css.length : end + 2;
      i = kept - 1;
    } else if ((char === 'u' || char === 'U') && css.slice(i, i + 4).toLowerCase() === 'url(' && !NAME_CHAR.test(css[i - 1] ?? '')) {
      i = skipUrl(css, i + 4);
    }
  }

  return stripped + css.slice(kept);
}

/**
 * Finds the end of a string.
 *
 * @param css - The stylesheet.
 * @param start - The offset after the opening quote.
 * @param quote - The opening quote.
 * @returns The offset of the closing quote, or of the line break ending a string never closed.
 */
function skipString(css: string, start: number, quote: string): number {
  let i = start;
  while (i < css.length && css[i] !== quote && !LINE_BREAKS.includes(css[i])) {
    // An escape, a line break too, which goes on with the string
    i += css[i] === '\\' ? 2 : 1;
  }

  return i;
}

/**
 * Finds the end of the argument of a `url(`: an unquoted URL, up to its `)`, or a string, left to the caller.
 *
 * @param css - The stylesheet.
 * @param start - The offset after `url(`.
 * @returns The offset of the last character read, the caller going on after it.
 */
function skipUrl(css: string, start: number): number {
  let i = start;
  while (i < css.length && WHITESPACE.includes(css[i])) {
    i++;
  }

  if (css[i] === '"' || css[i] === '\'') {
    return i - 1;
  }

  while (i < css.length && css[i] !== ')') {
    i += css[i] === '\\' ? 2 : 1;
  }

  return i;
}
