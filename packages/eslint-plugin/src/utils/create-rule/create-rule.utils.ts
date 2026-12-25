import { ESLintUtils } from '@typescript-eslint/utils';

/**
 * Creates a rule whose documentation is its section of the guide of the site.
 */
export const createRule = ESLintUtils.RuleCreator(name => `https://xaendar.eu/en/tools/eslint#${name}`);
