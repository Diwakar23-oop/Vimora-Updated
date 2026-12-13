import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['client/dist/**', '**/node_modules/**'] },
  {
    files: ['server/{src,scripts,test,api}/**/*.js'],
    languageOptions: { globals: globals.node },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
];
