import type { QueueConnector, QueueHandler, QueueMessage } from '../types';

interface Subscription {
  handler: QueueHandler;
  maxAttempts: number;
}

/**
 * Cola en memoria con reintentos y cola de mensajes muertos (DLQ): un mensaje que falla se reencola al final
 * (no bloquea a los demás) y tras maxAttempts pasa a la DLQ. Equivale a SQS con redrive policy o a un tópico
 * de Kafka con reintentos. `guard` lo usa la inyección de fallos para simular la cola caída.
 */
export class MemoryQueue implements QueueConnector {
  readonly driver: string = 'memory';
  private readonly log = new Map<string, QueueMessage[]>();
  private readonly pending = new Map<string, QueueMessage[]>();
  private readonly dead = new Map<string, QueueMessage[]>();
  private readonly subscriptions = new Map<string, Subscription[]>();

  constructor(private readonly guard: () => void = () => undefined) {}

  async publish(topic: string, message: QueueMessage): Promise<void> {
    await Promise.resolve();
    this.guard();
    const copy = structuredClone({ ...message, attempts: 0 });
    this.list(this.log, topic).push(structuredClone(copy));
    this.list(this.pending, topic).push(copy);
  }

  subscribe(topic: string, handler: QueueHandler, options: { maxAttempts?: number } = {}): void {
    this.list(this.subscriptions, topic).push({ handler, maxAttempts: options.maxAttempts ?? 3 });
  }

  async drain(): Promise<void> {
    for (const [topic, queue] of this.pending) {
      const subs = this.subscriptions.get(topic) ?? [];
      if (!subs.length) continue;
      const maxAttempts = Math.min(...subs.map((s) => s.maxAttempts));
      while (queue.length) {
        const message = queue.shift();
        if (!message) break;
        await this.deliver(topic, message, subs, maxAttempts, queue);
      }
    }
  }

  published(topic: string): Promise<QueueMessage[]> {
    return Promise.resolve(structuredClone(this.log.get(topic) ?? []));
  }

  deadLetters(topic: string): Promise<QueueMessage[]> {
    return Promise.resolve(structuredClone(this.dead.get(topic) ?? []));
  }

  private async deliver(
    topic: string,
    message: QueueMessage,
    subs: Subscription[],
    maxAttempts: number,
    queue: QueueMessage[],
  ): Promise<void> {
    message.attempts = (message.attempts ?? 0) + 1;
    try {
      for (const sub of subs) await sub.handler(structuredClone(message));
    } catch (error) {
      message.error = error instanceof Error ? error.message : String(error);
      if (message.attempts >= maxAttempts) this.list(this.dead, topic).push(message);
      else queue.push(message);
    }
  }

  private list<T>(map: Map<string, T[]>, key: string): T[] {
    const existing = map.get(key);
    if (existing) return existing;
    const created: T[] = [];
    map.set(key, created);
    return created;
  }
}
