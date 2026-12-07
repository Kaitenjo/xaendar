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
 * Removes the block comments (`/* ... *\/`) of a stylesheet.
 *
 * @param css - The stylesheet.
 * @returns The stylesheet without comments.
 */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}
