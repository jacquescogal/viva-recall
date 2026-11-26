// ESLint 9 flat config. Not type-aware, to stay fast; `npm run typecheck` covers types.
import { defineConfig } from 'eslint/config'
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default defineConfig(
  { ignores: ['out/', 'dist/', 'node_modules/', '.foreman/', 'coverage/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      // 34 existing `any`s (mostly IPC/LLM payloads and test doubles); typing them is a refactor of its own.
      '@typescript-eslint/no-explicit-any': 'warn',
      // Allow the codebase's convention for dropping a field or arg: `const { x: _, ...rest } = o`, `(_d) => ...`.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true }
      ]
    }
  },
  {
    // Only the two classic hooks rules; v7's `recommended` also enables React Compiler rules this app doesn't use.
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  { files: ['src/renderer/**'], languageOptions: { globals: globals.browser } },
  {
    files: ['src/main/**', 'src/preload/**', 'scripts/**', '*.config.{js,mjs,ts}'],
    languageOptions: { globals: globals.node }
  },
  // The e2e runner is Node, but its page.evaluate callbacks run in the renderer.
  { files: ['e2e/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  // Tests run in Node (*.test.ts) or jsdom (*.test.tsx) under vitest, with explicit vitest imports.
  { files: ['src/**/*.test.{ts,tsx}'], languageOptions: { globals: { ...globals.node, ...globals.browser } } }
)
