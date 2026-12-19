import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import playwright from 'eslint-plugin-playwright';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Reglas por capa (ver docs/REGLAS.md):
 *  - Todo TS: typescript-eslint estricto con tipos (promesas sin await, any, etc.).
 *  - Pasos, page objects y semilla: reglas de Playwright (esperas web-first, sin waitForTimeout, sin force...).
 *  - Sin URLs escritas: salen de config/environments o de variables de entorno.
 *  - perf/ (k6): JS con los globales de k6; el resto de reglas de k6 está en tools/quality/lint-k6.ts.
 */
const noHardcodedUrls = {
  selector: 'Literal[value=/^https?:\\/\\//]',
  message:
    'No escribas URLs en el código: usa config/environments/<ambiente>.json o BASE_URL / API_BASE_URL.',
};
const noHardcodedUrlsInTemplates = {
  selector: 'TemplateElement[value.raw=/^https?:\\/\\//]',
  message: noHardcodedUrls.message,
};

export default tseslint.config(
  {
    ignores: [
      'node_modules',
      '.features-gen',
      'reports',
      'test-results',
      'allure-results',
      'playwright-report',
      'snapshots',
      // Skills oficiales de k6 (k6 x agent init): plantillas de terceros, se regeneran con el workflow Actualizar agentes
      '.claude/skills',
      // Generado por npm run kiro:instalar desde el repo de agentes
      '.kiro/agents',
      '.kiro/prompts',
      '.kiro/skills',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      'no-console': 'off',
    },
  },
  {
    // Calidad y mantenibilidad (SonarJS): complejidad cognitiva, duplicados, código muerto y bugs comunes.
    files: ['**/*.ts'],
    ...sonarjs.configs.recommended,
    rules: {
      ...sonarjs.configs.recommended.rules,
      'sonarjs/cognitive-complexity': ['error', 20],
      'sonarjs/todo-tag': 'warn',
      // Estilo: prettier y la revisión ya lo cubren
      'sonarjs/no-nested-template-literals': 'off',
      'sonarjs/no-nested-conditional': 'off',
      complexity: ['error', 20],
      'max-depth': ['error', 4],
      'max-params': ['error', 5],
    },
  },
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    ...playwright.configs['flat/recommended'],
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-wait-for-selector': 'error',
      'playwright/no-networkidle': 'error',
      'playwright/no-force-option': 'error',
      'playwright/no-page-pause': 'error',
      'playwright/no-element-handle': 'error',
      'playwright/no-eval': 'error',
      'playwright/no-focused-test': 'error',
      'playwright/missing-playwright-await': 'error',
      'playwright/prefer-web-first-assertions': 'error',
      'playwright/prefer-to-have-length': 'error',
      'playwright/prefer-to-have-count': 'error',
      'playwright/no-useless-await': 'error',
      'playwright/no-useless-not': 'error',
      // Los pasos no son tests: las aserciones viven en pasos "Entonces" y en métodos expect* de los page objects
      'playwright/expect-expect': 'off',
      'playwright/no-standalone-expect': 'off',
      'no-restricted-syntax': ['error', noHardcodedUrls, noHardcodedUrlsInTemplates],
    },
  },
  {
    // Los selectores viven en los page objects; los pasos usan page objects o roles accesibles
    files: ['src/steps/**/*.ts'],
    rules: { 'playwright/no-raw-locators': 'error' },
  },
  {
    files: ['tools/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // node:test: describe/test devuelven promesas que gestiona el propio runner.
    files: ['unit/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
  {
    files: ['perf/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        __ENV: 'readonly',
        __VU: 'readonly',
        __ITER: 'readonly',
        open: 'readonly',
        console: 'readonly',
      },
    },
    rules: { 'no-restricted-syntax': ['error', noHardcodedUrlsInTemplates] },
  },
  {
    // Vista del flujo (npm run flujo:generar): JS de navegador que se incrusta en reports/flujo/flujo.html.
    files: ['tools/flow/assets/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser } },
  },
  {
    files: ['*.config.js', 'eslint.config.js', 'tools/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
