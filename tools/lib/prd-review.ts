/**
 * Revisión de la historia (PRD) antes de diseñar pruebas: huecos y ambigüedades se vuelven preguntas, no supuestos.
 * Las reglas son deterministas y dan un piso reproducible; el agente (skill skl-req-prd-analysis) agrega su criterio encima
 * y una persona aprueba el comentario antes de publicarlo en Jira.
 */
export interface PrdCriterion {
  id: string;
  text: string;
}
export interface PrdStory {
  key: string;
  summary: string;
  narrative?: string;
  acceptanceCriteria: PrdCriterion[];
  testTypes?: string[];
  technical?: boolean;
  notes?: string;
}

export type FindingKind = 'ambiguedad' | 'hueco' | 'medible' | 'alcance' | 'duplicado';
export type FindingLevel = 'bloquea' | 'importante' | 'menor';

export interface PrdFinding {
  kind: FindingKind;
  level: FindingLevel;
  ac?: string;
  evidence: string;
  question: string;
}

/** Palabras que no se pueden probar sin una definición (se buscan como palabra completa, sin tildes). */
const VAGUE = [
  'rapido',
  'rapidamente',
  'adecuado',
  'adecuadamente',
  'correctamente',
  'facil',
  'intuitivo',
  'amigable',
  'apropiado',
  'suficiente',
  'normalmente',
  'generalmente',
  'optimo',
  'eficiente',
  'robusto',
  'razonable',
  'etc',
  'entre otros',
  'y/o',
  'segun corresponda',
  'si aplica',
  'tbd',
  'por definir',
  'pendiente',
];
const PERFORMANCE = /\b(?:tiempo|rendimiento|carga|concurren\w*|usuarios? simult\w*|latencia|respuesta)\b/;
const HAS_NUMBER_UNIT = /\d\s?(?:ms|s|segundos?|minutos?|min|usuarios|vus?|rps|peticiones|%)(?![a-z])/;
const NEGATIVE: RegExp[] = [
  /\berror/,
  /\binvalid/,
  /\bincorrect/,
  /\brechaz/,
  /\bno (?:puede|permite|existe|debe)\b/,
  /\bvaci/,
  /\bbloquead/,
  /\b[45]\d\d\b/,
  /\bfalla/,
  /\bsin (?:token|sesion|permiso)/,
];
const LIMITS = /\b(?:maxim\w*|minim\w*|hasta|limite\w*|entre \d+ y \d+|al menos|como mucho|mayor|menor)\b/;
const QUANTITY = /\b(?:cantidad|campo\w*|longitud|caracteres|monto|importe|precio|edad|archivo\w*)\b/;
const ACCESS = /\b(?:rol\w*|permiso\w*|autoriz\w*|sesion|autentic\w*|token|administrador|anonim\w*)\b/;

/** Minúsculas y sin tildes, para comparar sin depender de cómo se escribió. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const VAGUE_RE = VAGUE.map((w) => [w, new RegExp(`(?:^|[^a-z])${escapeRe(w)}(?:$|[^a-z])`)] as const);

function vagueWords(text: string): string[] {
  const t = normalize(text);
  return VAGUE_RE.filter(([, re]) => re.test(t)).map(([w]) => w);
}

function criterionFindings(ac: PrdCriterion): PrdFinding[] {
  const out: PrdFinding[] = [];
  const t = normalize(ac.text);
  const vague = vagueWords(ac.text);
  if (vague.length)
    out.push({
      kind: 'ambiguedad',
      level: 'importante',
      ac: ac.id,
      evidence: `usa "${vague.join('", "')}"`,
      question: `¿Qué valor o condición concreta hace que ${ac.id} se cumpla? "${vague[0]}" no se puede verificar.`,
    });
  if (PERFORMANCE.test(t) && !HAS_NUMBER_UNIT.test(t))
    out.push({
      kind: 'medible',
      level: 'importante',
      ac: ac.id,
      evidence: 'habla de tiempo o carga sin cifra ni unidad',
      question: `¿Cuál es el umbral de ${ac.id} (p. ej. p95 en ms, usuarios concurrentes y tasa de error aceptable)?`,
    });
  if (QUANTITY.test(t) && !LIMITS.test(t) && !/\d/.test(t))
    out.push({
      kind: 'hueco',
      level: 'menor',
      ac: ac.id,
      evidence: 'menciona un dato sin límites',
      question: `¿Qué límites tiene el dato de ${ac.id} (mínimo, máximo, formato)? Sin ellos no hay valores límite que probar.`,
    });
  const conditions = t.split(/\b(?:y|ademas|tambien)\b|;/).length;
  if (ac.text.length > 280 || conditions > 4)
    out.push({
      kind: 'alcance',
      level: 'menor',
      ac: ac.id,
      evidence: `${String(conditions)} condiciones en un solo criterio`,
      question: `¿Se puede dividir ${ac.id} en criterios independientes? Hoy un fallo no diría cuál parte falló.`,
    });
  return out;
}

function storyFindings(story: PrdStory): PrdFinding[] {
  const out: PrdFinding[] = [];
  const all = story.acceptanceCriteria.map((a) => normalize(a.text)).join(' \n ');
  if (!story.acceptanceCriteria.length) {
    out.push({
      kind: 'hueco',
      level: 'bloquea',
      evidence: 'la historia no tiene criterios de aceptación',
      question:
        '¿Cuáles son los criterios de aceptación? Sin ellos no hay qué probar ni cómo saber si está terminada.',
    });
    return out;
  }
  if (!NEGATIVE.some((re) => re.test(all)))
    out.push({
      kind: 'hueco',
      level: 'importante',
      evidence: 'ningún criterio describe qué pasa cuando algo sale mal',
      question:
        '¿Qué debe pasar con datos inválidos, campos vacíos o si falla una dependencia (mensaje, código, estado)?',
    });
  const types = story.testTypes ?? [];
  const exposed = types.some((t) => ['ui', 'api', 'mobile', 'security'].includes(t));
  if (exposed && !ACCESS.test(`${all} ${normalize(story.narrative ?? '')}`))
    out.push({
      kind: 'hueco',
      level: 'importante',
      evidence: 'no se dice quién puede hacerlo',
      question: '¿Qué roles pueden hacerlo y qué ve un usuario sin sesión o sin permiso?',
    });
  if (types.includes('ui') && !/figma|diseno|maqueta|mockup/.test(normalize(`${story.notes ?? ''} ${all}`)))
    out.push({
      kind: 'alcance',
      level: 'menor',
      evidence: 'historia con interfaz sin referencia de diseño',
      question:
        '¿Hay un diseño (Figma) de referencia para estas pantallas? Si existe, enlázalo para compararlo.',
    });
  return out;
}

function duplicates(story: PrdStory): PrdFinding[] {
  const seen = new Map<string, string>();
  const out: PrdFinding[] = [];
  for (const ac of story.acceptanceCriteria) {
    const k = normalize(ac.text).replace(/\W+/g, ' ').trim();
    const prev = seen.get(k);
    if (prev)
      out.push({
        kind: 'duplicado',
        level: 'menor',
        ac: ac.id,
        evidence: `igual a ${prev}`,
        question: `¿${ac.id} y ${prev} son el mismo criterio? Si no, ¿qué los diferencia?`,
      });
    else seen.set(k, ac.id);
  }
  return out;
}

const ORDER: Record<FindingLevel, number> = { bloquea: 0, importante: 1, menor: 2 };

export function reviewStory(story: PrdStory): PrdFinding[] {
  return [
    ...storyFindings(story),
    ...story.acceptanceCriteria.flatMap(criterionFindings),
    ...duplicates(story),
  ].sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

/** Veredicto: lista para diseñar, con preguntas (se diseña y se marca el supuesto) o bloqueada. */
export function verdict(findings: PrdFinding[]): 'lista' | 'con-preguntas' | 'bloqueada' {
  if (findings.some((f) => f.level === 'bloquea')) return 'bloqueada';
  return findings.some((f) => f.level === 'importante') ? 'con-preguntas' : 'lista';
}

/** Borrador del comentario de Jira (wiki markup). Se publica solo con aprobación (npm run prd:revisar -- --publicar). */
export function jiraCommentDraft(story: PrdStory, findings: PrdFinding[], marker: string): string {
  if (!findings.length)
    return `${marker}\nh3. Revisión de QA de ${story.key}\nSin preguntas: los criterios se pueden probar tal como están.`;
  return [
    marker,
    `h3. Revisión de QA de ${story.key}: ${String(findings.length)} pregunta(s) antes de diseñar las pruebas`,
    'Para no probar con supuestos, necesitamos confirmar:',
    ...findings.map((f) => `# ${f.ac ? `*${f.ac}* · ` : ''}${f.question} _(${f.kind}, ${f.level})_`),
    '_Respondan en este hilo; QA actualiza los criterios y el diseño de pruebas con lo que se acuerde._',
  ].join('\n');
}
