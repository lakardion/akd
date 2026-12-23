import { readFileSync } from 'node:fs';
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/** Paths that tsconfig.json excludes are not linted either. */
const { exclude } = JSON.parse(readFileSync('tsconfig.json', 'utf8'));

export default tseslint.config(
  { ignores: ['.cloudflare', 'src/routeTree.gen.ts', ...exclude] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  { rules: { 'react-hooks/exhaustive-deps': 'error' } },
);
