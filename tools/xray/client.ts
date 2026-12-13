import { rules } from '../lib/rules';

/**
 * Cliente mínimo de Xray Cloud (API v2). Credenciales: XRAY_CLIENT_ID y XRAY_CLIENT_SECRET
 * (Jira → Aplicaciones → Xray → API Keys). XRAY_BASE_URL cambia la región (por defecto la de config/qa-rules.json).
 */
export function xrayConfig() {
  const clientId = process.env.XRAY_CLIENT_ID;
  const clientSecret = process.env.XRAY_CLIENT_SECRET;
  const baseUrl = (process.env.XRAY_BASE_URL ?? rules.xray.baseUrl).replace(/\/+$/, '');
  if (!clientId || !clientSecret) {
    return {
      ok: false as const,
      missing: [!clientId && 'XRAY_CLIENT_ID', !clientSecret && 'XRAY_CLIENT_SECRET'].filter(
        Boolean,
      ) as string[],
    };
  }
  return { ok: true as const, clientId, clientSecret, baseUrl };
}

export interface ImportResponse {
  id: string;
  key: string;
  self: string;
}

export class XrayClient {
  private constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  static async fromEnv(): Promise<XrayClient> {
    const cfg = xrayConfig();
    if (!cfg.ok) throw new Error(`Faltan variables de Xray: ${cfg.missing.join(', ')}`);
    const res = await fetch(`${cfg.baseUrl}/api/v2/authenticate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret }),
    });
    if (!res.ok)
      throw new Error(`Xray authenticate -> ${String(res.status)}: ${(await res.text()).slice(0, 300)}`);
    return new XrayClient(cfg.baseUrl, (await res.json()) as string);
  }

  /** Importa resultados en formato Xray JSON creando la ejecución con los campos de Jira de `info`. */
  async importExecution(info: unknown, results: unknown): Promise<ImportResponse> {
    const form = new FormData();
    form.append('info', new Blob([JSON.stringify(info)], { type: 'application/json' }), 'info.json');
    form.append('results', new Blob([JSON.stringify(results)], { type: 'application/json' }), 'results.json');
    const res = await fetch(`${this.baseUrl}/api/v2/import/execution/multipart`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}` },
      body: form,
    });
    if (!res.ok) throw new Error(`Xray import -> ${String(res.status)}: ${(await res.text()).slice(0, 500)}`);
    return (await res.json()) as ImportResponse;
  }
}
