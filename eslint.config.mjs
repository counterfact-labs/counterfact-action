import js from '@eslint/js';
import globals from 'globals';
export default [js.configs.recommended, {
  files: ['**/*.mjs'],
  languageOptions: { globals: globals.node },
  rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
}, {
  // A catch with no binding drops the cause; name it and add a failureDetail debug line, or disable this rule with the reason.
  files: ['src/**/*.mjs'],
  rules: { 'no-restricted-syntax': ['error', { selector: 'CatchClause[param=null]', message: 'Name the caught error and record failureDetail, or disable this rule with the reason the error is safe to drop.' }] },
}];
