import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  applyDiscovery,
  checkRulesAgainstBoard,
  normalizeJiraUrl,
  pickBugType,
  pickStatus,
  pickSubtaskType,
  storyTypes,
  upsertEnv,
  type Discovery,
} from '../tools/lib/onboarding';
import { rules } from '../tools/lib/rules';

const english: Discovery = {
  project: 'PAY',
  issueTypes: [
    { name: 'Story', subtask: false },
    { name: 'Bug', subtask: false },
    { name: 'Task', subtask: false },
    { name: 'Sub-task', subtask: true },
  ],
  statuses: ['To Do', 'In Progress', 'In QA', 'Done'],
};

describe('onboarding: estados y tipos del tablero', () => {
  test('encuentra estados sin importar idioma, tildes ni mayúsculas', () => {
    assert.equal(pickStatus(['por hacer', 'EN CURSO'], ['Por hacer']), 'por hacer');
    assert.equal(pickStatus(['Revisión', 'Done'], ['En revisión', 'Revision']), 'Revisión');
    assert.equal(pickStatus(['Done'], ['Finalizado']), undefined);
  });
  test('elige subtarea, bug e historias', () => {
    assert.equal(pickSubtaskType(english.issueTypes, 'Subtask'), 'Sub-task');
    assert.equal(pickBugType(english.issueTypes, ['Bug', 'Error'], 'Tarea'), 'Bug');
    assert.equal(pickBugType([{ name: 'Tarea', subtask: false }], ['Bug'], 'Tarea'), 'Tarea');
    assert.deepEqual(storyTypes(english.issueTypes), ['Story']);
  });
});

describe('onboarding: aplicar lo descubierto', () => {
  test('ajusta proyecto, JQL, subtareas, estados y bug para un tablero en inglés', () => {
    const { rules: r, warnings } = applyDiscovery(rules, english);
    assert.equal(r.jira.project, 'PAY');
    assert.match(r.jira.defaultJql, /^project = PAY AND issuetype in \(Story\) AND labels in \("qa-ui"/);
    assert.match(r.jira.defaultJql, /sprint in openSprints\(\)/);
    assert.equal(r.subtasks.issueType, 'Sub-task');
    assert.deepEqual(
      [r.workflow.designStatus, r.workflow.qaStatus, r.subtasks.status.failed, r.subtasks.status.passed],
      ['To Do', 'In QA', 'In Progress', 'Done'],
    );
    assert.equal(r.bugs.issueTypes[0], 'Bug');
    assert.deepEqual(warnings, []);
    assert.equal(rules.jira.project, 'SCRUM', 'no modifica las reglas originales');
  });
  test('kanban: JQL sin sprint; tablero sin estado de QA ni subtareas da avisos', () => {
    const { rules: r, warnings } = applyDiscovery(
      rules,
      { project: 'OPS', issueTypes: [{ name: 'Task', subtask: false }], statuses: ['Open', 'Closed'] },
      { sprint: false },
    );
    assert.doesNotMatch(r.jira.defaultJql, /openSprints/);
    assert.equal(r.workflow.designStatus, 'Open');
    assert.equal(r.subtasks.status.passed, 'Closed');
    assert.equal(warnings.length, 3);
  });
  test('el tablero de ejemplo (SCRUM) pasa todas las comprobaciones', () => {
    const board: Discovery = {
      project: 'SCRUM',
      issueTypes: [
        { name: 'Historia', subtask: false },
        { name: 'Error', subtask: false },
        { name: 'Subtask', subtask: true },
      ],
      statuses: ['Por hacer', 'En curso', 'Control de calidad', 'Finalizado'],
    };
    assert.ok(checkRulesAgainstBoard(rules, board).every((c) => c.status === 'ok'));
    const broken = checkRulesAgainstBoard(rules, { ...board, statuses: ['Por hacer', 'Finalizado'] });
    assert.equal(broken.find((c) => c.name === 'Estado de QA')?.status, 'fail');
  });
});

describe('onboarding: .env y URL', () => {
  test('actualiza variables conservando comentarios y descomenta las que estaban comentadas', () => {
    const before = '# Jira\nJIRA_BASE_URL=https://old.atlassian.net\n# JIRA_EMAIL=\nTEST_ENV=qa\n';
    const after = upsertEnv(before, {
      JIRA_BASE_URL: 'https://new.atlassian.net',
      JIRA_EMAIL: 'qa@example.com',
      JIRA_API_TOKEN: 'abc def',
    });
    assert.equal(
      after,
      '# Jira\nJIRA_BASE_URL=https://new.atlassian.net\nJIRA_EMAIL=qa@example.com\nTEST_ENV=qa\nJIRA_API_TOKEN="abc def"\n',
    );
  });
  test('normaliza la URL de Jira y exige https', () => {
    assert.equal(
      normalizeJiraUrl(' https://acme.atlassian.net/jira/software/projects '),
      'https://acme.atlassian.net',
    );
    // eslint-disable-next-line sonarjs/no-clear-text-protocols -- se prueba justamente que http se rechaza
    assert.throws(() => normalizeJiraUrl('http://acme.atlassian.net'), /https/);
    assert.throws(() => normalizeJiraUrl('acme'), /Invalid URL|URL/);
  });
});
