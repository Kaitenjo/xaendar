import type { SourceFile } from '../../../core/sources/source-files.utils';
import formHarnessSpecCode from '../../../examples/patterns/forms/rating-form/rating-form.xd.component.spec.ts?raw';

/**
 * The snippet `signup.checks.ts`, shown by the page patterns/forms: the validators of a form, for its template and for
 * the server.
 */
export const SIGNUP_CHECKS: SourceFile = {
  name: 'signup.checks.ts', lang: 'ts', code: `import { email, minLength, required } from '@xaendar/forms/validators';

export const SIGNUP_CHECKS = {
  name: [required('Enter your name.'), minLength(2, 'At least 2 letters.')],
  email: [required('Enter your email.'), email()]
};`
};

/**
 * The snippet `signup.handler.ts`, shown by the page patterns/forms: the server checking the data of the form with the
 * validators of {@link SIGNUP_CHECKS}.
 */
export const SIGNUP_HANDLER: SourceFile = {
  name: 'signup.handler.ts', lang: 'ts', code: `import { SIGNUP_CHECKS } from './signup.checks.ts';

export async function signUp(request: Request): Promise<Response> {
  const data = await request.formData();
  const errors: Record<string, string> = {};

  for (const [name, checks] of Object.entries(SIGNUP_CHECKS)) {
    const entry = data.get(name);
    const value = typeof entry === 'string' ? entry : null; // A file in place of a text is no value
    const message = checks.flatMap(check => Object.values(check(value) ?? {}))[0];
    if (message) {
      errors[name] = message; // { email: 'Enter a valid email address.' }
    }
  }

  if (Object.keys(errors).length) {
    return Response.json(errors, { status: 422 });
  }

  // Save the user here
  return new Response(null, { status: 204 });
}`
};

/**
 * The snippet `rating-form.xd.component.spec.ts`, shown by the page patterns/forms and by the Testing guide: the spec of
 * the rating form of the page, read from the example, whose specs run it, through `formHarness` and `formFieldHarness`.
 */
export const FORM_HARNESS_SPEC: SourceFile = { name: 'rating-form.xd.component.spec.ts', lang: 'ts', code: formHarnessSpecCode };
