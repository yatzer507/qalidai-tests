/**
 * Decide qué pruebas corre un PR a partir de los archivos que cambió. Ante la duda corre todo: es más barato correr de
 * más que dejar pasar una regresión.
 */
export interface AffectedScenario {
  file: string;
  tags: string[];
  stepTexts: string[];
}

export interface AffectedInput {
  files: string[];
  scenarios: AffectedScenario[];
  /** Expresiones de pasos definidas en cada archivo de src/steps cambiado. */
  stepPatterns: Record<string, string[]>;
  /** true si la expresión de un paso coincide con el texto de un paso del feature. */
  matches: (pattern: string, text: string) => boolean;
}

export interface Affected {
  mode: 'all' | 'subset' | 'none';
  stories: string[];
  perf: boolean;
  reasons: string[];
}

const STORY = /^@[A-Z][A-Z0-9]+-\d+$/;
const KEY_IN_NAME = /^([A-Z][A-Z0-9]+-\d+)[-.]/;
const NO_TESTS = ['docs/', '.claude/', '.kiro/', 'reports/', '.husky/'];

const storiesOf = (tags: string[]) => tags.filter((t) => STORY.test(t)).map((t) => t.slice(1));
const baseName = (f: string) => f.slice(f.lastIndexOf('/') + 1);

function storiesForSteps(file: string, input: AffectedInput): string[] {
  const patterns = input.stepPatterns[file] ?? [];
  const hit = input.scenarios.filter((s) =>
    s.stepTexts.some((text) => patterns.some((p) => input.matches(p, text))),
  );
  return hit.flatMap((s) => storiesOf(s.tags));
}

type Verdict =
  { kind: 'none' } | { kind: 'perf' } | { kind: 'all'; reason: string } | { kind: 'stories'; keys: string[] };

function classify(file: string, input: AffectedInput): Verdict {
  if (file.endsWith('.md') || NO_TESTS.some((p) => file.startsWith(p))) return { kind: 'none' };
  if (file.startsWith('perf/')) return { kind: 'perf' };
  if (file.startsWith('features/') && file.endsWith('.feature')) {
    const keys = input.scenarios.filter((s) => s.file === file).flatMap((s) => storiesOf(s.tags));
    return keys.length ? { kind: 'stories', keys } : { kind: 'none' };
  }
  const reqKey = file.startsWith('requirements/') ? KEY_IN_NAME.exec(baseName(file))?.[1] : undefined;
  if (reqKey) return { kind: 'stories', keys: [reqKey] };
  if (file.startsWith('src/steps/') && file.endsWith('.steps.ts')) {
    const keys = storiesForSteps(file, input);
    return keys.length
      ? { kind: 'stories', keys }
      : { kind: 'all', reason: `${file}: no se pudo ligar a escenarios` };
  }
  return { kind: 'all', reason: `${file}: afecta a todas las pruebas` };
}

export function affectedTests(input: AffectedInput): Affected {
  const stories = new Set<string>();
  const reasons: string[] = [];
  let perf = false;
  let all = false;
  for (const file of input.files) {
    const v = classify(file, input);
    if (v.kind === 'perf') perf = true;
    if (v.kind === 'all') {
      all = true;
      reasons.push(v.reason);
    }
    if (v.kind === 'stories') {
      for (const k of v.keys) stories.add(k);
      reasons.push(`${file}: ${[...new Set(v.keys)].join(', ')}`);
    }
  }
  if (all) return { mode: 'all', stories: [], perf: true, reasons };
  const sorted = [...stories].sort((a, b) => a.localeCompare(b));
  return { mode: sorted.length ? 'subset' : 'none', stories: sorted, perf, reasons };
}

/** Grep de Playwright para las historias (evita que @SCRUM-9 coincida con @SCRUM-90 o @SCRUM-9.AC1). */
export function grepFor(stories: string[]): string {
  return stories.length ? `(${stories.map((s) => `@${s}`).join('|')})(?![\\d.])` : '';
}
