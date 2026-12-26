import { describe, expect, it } from 'vitest';
import { describeFileError, formatProblem } from './i18n-problem.utils';

describe('formatProblem()', () => {
  it('writes the file and the line first, then the severity and the message', () => {
    expect(formatProblem({ file: 'src/a.html', line: 3, severity: 'error', message: 'Wrong' })).toBe('src/a.html:3: error: Wrong');
    expect(formatProblem({ file: 'locale/it.json', severity: 'warning', message: 'Careful' })).toBe('locale/it.json: warning: Careful');
  });

  it('writes the control characters of a catalog as escapes, which the terminal would run', () => {
    expect(formatProblem({ file: 'locale/it.json', severity: 'error', message: 'The id "\u001b[31mx\u0007\u009b" is\n\tunknown' })).toBe('locale/it.json: error: The id "\\u001b[31mx\\u0007\\u009b" is\n\tunknown');
  });
});

describe('describeFileError()', () => {
  const text = 'one\ntwo\nthree';

  it('reads the line from the span of the error of a template, and its detail', () => {
    const error = Object.assign(new Error('[Parser] [Ln 2, Col 1] - Wrong\n ---> two'), { span: { start: 4, end: 7 }, detail: 'Wrong' });

    expect(describeFileError(error, 'a.html', text)).toEqual({ file: 'a.html', line: 2, severity: 'error', message: 'Wrong' });
  });

  it('reads the line from the span the error of a module gives as its cause', () => {
    expect(describeFileError(new Error('Bad msg', { cause: { start: 8, end: 13 } }), 'a.ts', text)).toEqual({ file: 'a.ts', line: 3, severity: 'error', message: 'Bad msg' });
  });

  it('gives no line to an error that tells no span, or whatever else was thrown', () => {
    expect(describeFileError(new Error('Bad', { cause: 'x' }), 'a.ts', text)).toEqual({ file: 'a.ts', line: undefined, severity: 'error', message: 'Bad' });
    expect(describeFileError('boom', 'a.ts', text)).toEqual({ file: 'a.ts', line: undefined, severity: 'error', message: 'boom' });
  });
});
