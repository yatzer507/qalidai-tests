import { loadLocalEnv, stripTrailingSlashes } from '../lib/env';

/**
 * Cliente mínimo de Jira Cloud (REST v3 para leer, v2 para comentarios en formato wiki).
 * Variables: JIRA_BASE_URL, JIRA_EMAIL y JIRA_API_TOKEN (o API_TOKEN_JIRA, el nombre del secret en GitHub).
 */
export interface JiraIssue {
  key: string;
  fields: {
    summary: string;
    description?: AdfNode | null;
    labels?: string[];
    priority?: { name: string } | null;
    issuetype: { name: string };
    status: { name: string };
    parent?: { key: string; fields?: { summary?: string } } | null;
  };
}

export interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

export function jiraConfig() {
  loadLocalEnv();
  const baseUrl = process.env.JIRA_BASE_URL ? stripTrailingSlashes(process.env.JIRA_BASE_URL) : undefined;
  const email = process.env.JIRA_EMAIL;
  const token = process.env.JIRA_API_TOKEN ?? process.env.API_TOKEN_JIRA;
  const missing = [
    !baseUrl && 'JIRA_BASE_URL',
    !email && 'JIRA_EMAIL',
    !token && 'JIRA_API_TOKEN (o API_TOKEN_JIRA)',
  ].filter(Boolean);
  if (missing.length || !baseUrl || !email || !token) {
    return { ok: false as const, missing: missing as string[] };
  }
  return {
    ok: true as const,
    baseUrl,
    auth: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`,
  };
}

export class JiraClient {
  constructor(
    private readonly baseUrl: string,
    private readonly auth: string,
  ) {}

  static fromEnv(): JiraClient {
    const cfg = jiraConfig();
    if (!cfg.ok) throw new Error(`Faltan variables de Jira: ${cfg.missing.join(', ')}`);
    return new JiraClient(cfg.baseUrl, cfg.auth);
  }

  browseUrl(key: string): string {
    return `${this.baseUrl}/browse/${key}`;
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: this.auth,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Jira ${method} ${path} -> ${String(res.status)}: ${text.slice(0, 300)}`);
    }
    return (res.status === 204 ? {} : await res.json()) as T;
  }

  /** Usuario dueño del token (valida URL, email y token). */
  async myself(): Promise<{ accountId: string; displayName: string }> {
    return this.request('GET', '/rest/api/3/myself');
  }

  /** Proyecto con sus tipos de issue (incluye si son subtarea). */
  async project(key: string): Promise<{
    key: string;
    name: string;
    style?: string;
    issueTypes: { name: string; subtask: boolean }[];
  }> {
    return this.request('GET', `/rest/api/3/project/${encodeURIComponent(key)}`);
  }

  /** Nombres de todos los estados que usan los tipos de issue del proyecto. */
  async projectStatuses(key: string): Promise<string[]> {
    const res = await this.request<{ statuses: { name: string }[] }[]>(
      'GET',
      `/rest/api/3/project/${encodeURIComponent(key)}/statuses`,
    );
    return [...new Set(res.flatMap((t) => t.statuses.map((s) => s.name)))];
  }

  /** Proyectos visibles para el usuario (para elegir el tablero). */
  async projects(): Promise<{ key: string; name: string }[]> {
    const res = await this.request<{ values: { key: string; name: string }[] }>(
      'GET',
      '/rest/api/3/project/search?maxResults=100&orderBy=name',
    );
    return res.values;
  }

  /** Nombres de los tipos de issue que se pueden crear en el proyecto. */
  async issueTypes(projectKey: string): Promise<string[]> {
    const res = await this.request<{ issueTypes?: { name: string }[]; values?: { name: string }[] }>(
      'GET',
      `/rest/api/3/issue/createmeta/${encodeURIComponent(projectKey)}/issuetypes`,
    );
    return (res.issueTypes ?? res.values ?? []).map((t) => t.name);
  }

  /** Mueve el issue al estado indicado si hay una transición hacia él (si ya está ahí, no hace nada). */
  async transitionTo(key: string, status: string): Promise<boolean> {
    const { transitions } = await this.request<{ transitions: { id: string; to: { name: string } }[] }>(
      'GET',
      `/rest/api/3/issue/${key}/transitions`,
    );
    const target = transitions.find((t) => t.to.name.toLowerCase() === status.toLowerCase());
    if (!target) return false;
    await this.request('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: target.id } });
    return true;
  }

  /** Adjunta archivos a un issue. */
  async attach(key: string, files: { name: string; data: Buffer; contentType: string }[]): Promise<void> {
    if (!files.length) return;
    const form = new FormData();
    for (const f of files)
      form.append('file', new Blob([new Uint8Array(f.data)], { type: f.contentType }), f.name);
    const res = await fetch(`${this.baseUrl}/rest/api/3/issue/${key}/attachments`, {
      method: 'POST',
      headers: { Authorization: this.auth, 'X-Atlassian-Token': 'no-check' },
      body: form,
    });
    if (!res.ok)
      throw new Error(`Jira attach ${key} -> ${String(res.status)}: ${(await res.text()).slice(0, 300)}`);
  }

  async search(jql: string): Promise<JiraIssue[]> {
    const fields = ['summary', 'description', 'labels', 'priority', 'issuetype', 'status', 'parent'];
    const issues: JiraIssue[] = [];
    let nextPageToken: string | undefined;
    do {
      const page = await this.request<{ issues: JiraIssue[]; nextPageToken?: string; isLast?: boolean }>(
        'POST',
        '/rest/api/3/search/jql',
        { jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) },
      );
      issues.push(...page.issues);
      nextPageToken = page.isLast === false ? page.nextPageToken : undefined;
    } while (nextPageToken);
    return issues;
  }
}

/** Convierte el ADF de la descripción a markdown simple (títulos, párrafos y listas). */
export function adfToMarkdown(node: AdfNode | null | undefined): string {
  if (!node) return '';
  const inline = (n: AdfNode): string =>
    n.type === 'text'
      ? (n.text ?? '')
      : n.type === 'hardBreak'
        ? '\n'
        : (n.content ?? []).map(inline).join('');
  const block = (n: AdfNode, depth = 0): string[] => {
    switch (n.type) {
      case 'doc':
        return (n.content ?? []).flatMap((c) => block(c, depth));
      case 'heading':
        return [`${'#'.repeat(Number(n.attrs?.level ?? 2))} ${inline(n)}`, ''];
      case 'paragraph':
        return [inline(n), ''];
      case 'bulletList':
      case 'orderedList':
        return [...(n.content ?? []).flatMap((c) => block(c, depth)), ''];
      case 'listItem': {
        const [first, ...rest] = n.content ?? [];
        const head = first ? inline(first) : '';
        return [`${'  '.repeat(depth)}- ${head}`, ...rest.flatMap((c) => block(c, depth + 1))];
      }
      default:
        return n.content ? n.content.flatMap((c) => block(c, depth)) : [inline(n)];
    }
  };
  return block(node)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
