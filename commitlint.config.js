/** Commits convencionales: feat|fix|test|docs|chore|ci|refactor(alcance): descripción */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      ['jira', 'gherkin', 'steps', 'pages', 'api', 'perf', 'data', 'agents', 'ci', 'deps', 'docs', 'rules'],
    ],
    'subject-case': [0],
  },
};
