// eslint.config.cjs
// Security-focused ESLint config per AWS CDK Best Practices Guide (Section 7.3)
const { defineConfig } = require('eslint/config');
const security = require('eslint-plugin-security');
const globals = require('globals');

module.exports = defineConfig([{
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    globals: { ...globals.node },
  },
  plugins: { security },
  rules: {
    // ── Security rules (error = blocks commit) ──
    'security/detect-buffer-noassert':         'error',
    'security/detect-child-process':           'error',
    'security/detect-eval-with-expression':    'error',
    'security/detect-non-literal-fs-filename': 'error',
    'security/detect-non-literal-regexp':      'error',
    'security/detect-possible-timing-attacks': 'error',
    'security/detect-pseudoRandomBytes':       'error',
    'security/detect-unsafe-regex':            'error',

    // ── Warnings (flag but do not block) ──
    'security/detect-non-literal-require': 'warn',
    'security/detect-object-injection':    'warn',

    // ── General code quality ──
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-console':     'warn',
    'prefer-const':   'error',
    'no-var':         'error',
  },
  ignores: ['node_modules/', 'cdk.out/**', 'dist/**', '**/*.min.js'],
}]);
