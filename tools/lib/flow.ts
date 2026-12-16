/**
 * Flujo del agente de QA como fuente única (config/flujo-qa.json): fases, pasos, decisiones y reglas, cada paso con
 * los agentes, skills y scripts que lo implementan. tools/flow/build.ts lo cruza con el repo (frontmatter de
 * .claude/agents y .claude/skills, scripts de package.json) y genera el HTML interactivo. Si alguien agrega un agente
 * o una skill sin ubicarlo en el flujo, o el flujo nombra algo que no existe, `npm run flujo:check` falla.
 */
export interface FlowPhase {
  id: string;
  nombre: string;
  descripcion?: string;
}
export interface FlowNode {
  id: string;
  n?: number;
  tipo?: 'paso' | 'decision';
  fase: string;
  titulo: string;
  descripcion: string;
  agentes?: string[];
  skills?: string[];
  scripts?: string[];
  archivos?: string[];
}
export interface FlowEdge {
  de: string;
  a: string;
  etiqueta?: string;
}
export interface FlowConfig {
  titulo: string;
  subtitulo?: string;
  fases: FlowPhase[];
  nodos: FlowNode[];
  aristas: FlowEdge[];
  reglas: { titulo: string; detalle: string }[];
  /** Agentes o skills que pueden no estar instalados todavía (p. ej. de un PR sin fusionar). */
  opcionales?: string[];
}

export interface Definition {
  name: string;
  description: string;
  model?: string;
  tools?: string;
  file: string;
}

export interface RepoFacts {
  agents: Definition[];
  skills: Definition[];
  scripts: Record<string, string>;
}

/** Frontmatter YAML simple (clave: valor en una línea) de un agente o skill. */
export function frontmatter(text: string): Record<string, string> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m?.[1]) return {};
  const out: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const colon = line.indexOf(':');
    const key = line.slice(0, colon);
    if (colon > 0 && /^[A-Za-z_-]+$/.test(key))
      out[key] = line
        .slice(colon + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
  }
  return out;
}

export interface FlowIssue {
  level: 'error' | 'aviso';
  message: string;
}

/** Skills propias del flujo (las de k6 y otras de terceros no necesitan un lugar en el diagrama). */
const ownSkill = (name: string) => name.startsWith('qa-');

export function validateFlow(cfg: FlowConfig, repo: RepoFacts): FlowIssue[] {
  const issues: FlowIssue[] = [];
  const optional = new Set(cfg.opcionales ?? []);
  const agents = new Set(repo.agents.map((a) => a.name));
  const skills = new Set(repo.skills.map((s) => s.name));
  const nodes = new Set(cfg.nodos.map((n) => n.id));
  const phases = new Set(cfg.fases.map((f) => f.id));
  const missing = (kind: string, name: string, node: string) => {
    issues.push({
      level: optional.has(name) ? 'aviso' : 'error',
      message: `${node}: el ${kind} "${name}" no existe${optional.has(name) ? ' todavía (opcional)' : ''}`,
    });
  };
  for (const n of cfg.nodos) {
    if (!phases.has(n.fase))
      issues.push({ level: 'error', message: `${n.id}: fase desconocida "${n.fase}"` });
    const refs: [string, string[] | undefined, (x: string) => boolean][] = [
      ['agente', n.agentes, (x) => agents.has(x)],
      ['skill', n.skills, (x) => skills.has(x)],
      ['script', n.scripts, (x) => x in repo.scripts],
    ];
    for (const [kind, names, exists] of refs)
      for (const x of names ?? []) if (!exists(x)) missing(kind, x, n.id);
  }
  const ends = cfg.aristas.flatMap((e) => [e.de, e.a].map((end) => ({ e, end })));
  for (const { e, end } of ends.filter((x) => !nodes.has(x.end)))
    issues.push({ level: 'error', message: `arista ${e.de} → ${e.a}: no existe "${end}"` });
  return [...issues, ...placement(cfg, agents, skills)];
}

function placement(cfg: FlowConfig, agents: Set<string>, skills: Set<string>): FlowIssue[] {
  const placedAgents = new Set(cfg.nodos.flatMap((n) => n.agentes ?? []));
  const placedSkills = new Set(cfg.nodos.flatMap((n) => n.skills ?? []));
  const ids = cfg.nodos.map((n) => n.id);
  return [
    ...[...agents]
      .filter((a) => !placedAgents.has(a))
      .map((a) => `El agente ${a} no tiene lugar en config/flujo-qa.json`),
    ...[...skills]
      .filter((s) => ownSkill(s) && !placedSkills.has(s))
      .map((s) => `La skill ${s} no tiene lugar en config/flujo-qa.json`),
    ...ids.filter((x, i) => ids.indexOf(x) !== i).map((id) => `Paso repetido: ${id}`),
  ].map((message) => ({ level: 'error' as const, message }));
}

export interface FlowModel extends FlowConfig {
  generatedAt: string;
  commit?: string;
  repo?: string;
  agents: Definition[];
  skills: Definition[];
  scripts: Record<string, string>;
  issues: FlowIssue[];
  stats: { pasos: number; agentes: number; skills: number; scripts: number; reglas: number };
}

/** Modelo para el HTML: el flujo con solo las definiciones y scripts que usa, más avisos y totales. */
export function buildFlowModel(
  cfg: FlowConfig,
  repo: RepoFacts,
  meta: { generatedAt: string; commit?: string; repo?: string },
): FlowModel {
  const used = (pick: (n: FlowNode) => string[] | undefined) =>
    new Set(cfg.nodos.flatMap((n) => pick(n) ?? []));
  const usedScripts = used((n) => n.scripts);
  const scripts = Object.fromEntries(Object.entries(repo.scripts).filter(([k]) => usedScripts.has(k)));
  const agents = repo.agents.filter((a) => used((n) => n.agentes).has(a.name));
  const skills = repo.skills.filter((s) => used((n) => n.skills).has(s.name));
  return {
    ...cfg,
    ...meta,
    agents,
    skills,
    scripts,
    issues: validateFlow(cfg, repo),
    stats: {
      pasos: cfg.nodos.filter((n) => n.tipo !== 'decision').length,
      agentes: agents.length,
      skills: skills.length,
      scripts: Object.keys(scripts).length,
      reglas: cfg.reglas.length,
    },
  };
}
