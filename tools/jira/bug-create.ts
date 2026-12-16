import { rules } from '../lib/rules';
import type { JiraClient } from './client';

/** Creación de un bug en Jira, compartida por jira:sync (sin borrador) y bugs:aprobar (borrador aprobado). */
export interface NewBug {
  summary: string;
  description: string;
  labels: string[];
  priority: string;
  links: string[];
  evidence: { name: string; data: Buffer; contentType: string }[];
}

let issueType: string | undefined;

async function bugIssueType(jira: JiraClient): Promise<string> {
  if (!issueType) {
    const types = await jira.issueTypes(rules.jira.project);
    issueType = rules.bugs.issueTypes.find((t) => types.includes(t)) ?? rules.bugs.fallbackIssueType;
  }
  return issueType;
}

export async function createBug(jira: JiraClient, bug: NewBug): Promise<string> {
  const fields = {
    project: { key: rules.jira.project },
    issuetype: { name: await bugIssueType(jira) },
    summary: bug.summary.slice(0, 255),
    labels: bug.labels,
    description: bug.description,
  };
  let created: { key: string };
  try {
    created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', {
      fields: { ...fields, priority: { name: bug.priority } },
    });
  } catch {
    // Algunos esquemas de pantalla no aceptan prioridad: se crea sin ella.
    created = await jira.request<{ key: string }>('POST', '/rest/api/2/issue', { fields });
  }
  for (const other of bug.links.filter((k) => !k.startsWith('('))) {
    await jira
      .request('POST', '/rest/api/2/issueLink', {
        type: { name: rules.bugs.linkType },
        inwardIssue: { key: created.key },
        outwardIssue: { key: other },
      })
      .catch((e: unknown) => {
        console.warn(`No se pudo enlazar ${created.key} con ${other}: ${String(e)}`);
      });
  }
  if (bug.evidence.length)
    await jira.attach(created.key, bug.evidence).catch((e: unknown) => {
      console.warn(`No se pudo adjuntar la evidencia a ${created.key}: ${String(e)}`);
    });
  return created.key;
}
