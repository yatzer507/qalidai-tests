import type { LogEntry } from '../connectors';

/**
 * Regla de alerta por tasa de errores (equivale a una alarma de CloudWatch o una regla de Prometheus):
 * se dispara cuando las respuestas 5xx superan el umbral sobre el total de peticiones de la ventana.
 */
export function errorRate(logs: LogEntry[]): { total: number; errors: number; rate: number } {
  const requests = logs.filter((l) => l.event === 'http.request');
  const errors = requests.filter((l) => Number(l.status) >= 500).length;
  return { total: requests.length, errors, rate: requests.length ? errors / requests.length : 0 };
}

export const alertFires = (logs: LogEntry[], threshold: number) => errorRate(logs).rate > threshold;
