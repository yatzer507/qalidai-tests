import type { Mail, MailConnector } from '../types';

/** Buzón en memoria (equivale a Mailpit/MailHog): guarda cada correo enviado para verificarlo. */
export class MemoryMail implements MailConnector {
  readonly driver: string = 'memory';
  private readonly sent: Mail[] = [];

  constructor(private readonly guard: () => void = () => undefined) {}

  async send(mail: Mail): Promise<void> {
    await Promise.resolve();
    this.guard();
    this.sent.push(structuredClone(mail));
  }

  inbox(to: string): Promise<Mail[]> {
    return Promise.resolve(structuredClone(this.sent.filter((m) => m.to.toLowerCase() === to.toLowerCase())));
  }

  clear(): Promise<void> {
    this.sent.length = 0;
    return Promise.resolve();
  }
}
