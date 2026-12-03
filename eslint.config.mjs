// ESLint covers the Angular projects only (`projects/*`). The engine (`packages/engine`) keeps the
// upstream convention and is linted by oxlint (ticket "Lint, format, and quality gates"); it is
// ignored here on purpose.
//
// Rules are the angular-eslint recommended sets plus the few the project has decided on. Nothing
// is added "for completeness": a rule the project does not enforce does not belong in this file.

import angular from 'angular-eslint';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/.angular/**', 'packages/**', 'tools/**'],
  },
  {
    files: ['projects/**/*.ts'],
    extends: [...tseslint.configs.recommended, ...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      // The library prefix is `ng-docx` (selector `ng-docx-editor`); the demo is an application.
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'ngDocx', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: ['ng-docx', 'app'], style: 'kebab-case' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      'no-labels': 'error',
      // Same cap as the engine (oxlint `max-lines`), applied to adapter and demo code.
      'max-lines': ['error', { max: 1000, skipBlankLines: false, skipComments: false }],
    },
  },
  {
    files: ['projects/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {},
  },
  {
    // Tests: fakes and temporary `any` are normal.
    files: ['projects/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      // Test hosts are not public API: `test-host`, `plain-field`.
      '@angular-eslint/component-selector': 'off',
    },
  }
);
