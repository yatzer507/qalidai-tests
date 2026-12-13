import { createHash } from 'node:crypto';
import type { RiskLevel } from './rules';

/** Funciones puras de formato para Jira (subtareas de casos, ejecuciones y bugs). Tienen pruebas unitarias. */

export const shortHash = (text: string): string => createHash('sha1').update(text).digest('hex').slice(0, 10);

/** Etiqueta estable de un caso: misma historia + mismo nombre de escenario = misma subtarea. */
export const caseLabel = (prefix: string, story: string, scenario: string): string =>
  `${prefix}-${shortHash(`${story}|${scenario}`)}`;

export type Severity = 'Crítica' | 'Alta' | 'Media' | 'Baja';

/** Severidad del defecto (impacto en el negocio, ISTQB): riesgo del caso y si está en el camino crítico. */
export function severityFor(risk: RiskLevel, critical: boolean): Severity {
  if (risk === 'high') return critical ? 'Crítica' : 'Alta';
  if (risk === 'medium') return critical ? 'Alta' : 'Media';
  return 'Baja';
}

/** Prioridad de Jira a partir de la severidad. */
export function priorityFor(severity: Severity): 'Highest' | 'High' | 'Medium' | 'Low' {
  return ({ Crítica: 'Highest', Alta: 'High', Media: 'Medium', Baja: 'Low' } as const)[severity];
}

/**
 * Separa los pasos Gherkin en precondiciones (Dado), acciones (Cuando) y resultado esperado (Entonces),
 * para el reporte de defecto. "Y"/"Pero" heredan la sección del paso anterior.
 */
export function splitSteps(steps: string[]): {
  preconditions: string[];
  actions: string[];
  expected: string[];
} {
  const out = { preconditions: [] as string[], actions: [] as string[], expected: [] as string[] };
  let section: keyof typeof out = 'preconditions';
  for (const step of steps) {
    const keyword = step.split(' ')[0]?.toLowerCase() ?? '';
    if (['dado', 'dada', 'dados', 'dadas', 'given'].includes(keyword)) section = 'preconditions';
    else if (['cuando', 'when'].includes(keyword)) section = 'actions';
    else if (['entonces', 'then'].includes(keyword)) section = 'expected';
    out[section].push(step);
  }
  return out;
}

export interface EvidenceFile {
  name: string;
  contentType: string;
  path: string;
  size: number;
  failed: boolean;
}

/**
 * Elige la evidencia que cabe en el presupuesto: primero la de los casos fallidos (capturas, luego trace y video,
 * luego logs); de los casos que pasaron, solo la primera captura y los logs pequeños.
 */
export function pickEvidence(files: EvidenceFile[], budget: number): EvidenceFile[] {
  const weight = (f: EvidenceFile): number => {
    const kind = f.contentType.startsWith('image/')
      ? 0
      : f.contentType.includes('zip')
        ? 1
        : f.contentType.startsWith('video/')
          ? 2
          : 3;
    return (f.failed ? 0 : 10) + kind;
  };
  const chosen: EvidenceFile[] = [];
  const passedImage = new Set<string>();
  let total = 0;
  for (const f of [...files].sort((a, b) => weight(a) - weight(b))) {
    if (!f.failed) {
      if (f.contentType.startsWith('video/') || f.contentType.includes('zip')) continue;
      if (f.contentType.startsWith('image/')) {
        const key = f.path.split(/[\\/]/).slice(0, -1).join('/');
        if (passedImage.has(key)) continue;
        passedImage.add(key);
      } else if (f.size > 200_000) continue;
    }
    if (total + f.size > budget) continue;
    total += f.size;
    chosen.push(f);
  }
  return chosen;
}
