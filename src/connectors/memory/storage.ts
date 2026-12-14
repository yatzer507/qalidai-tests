import type { StorageConnector } from '../types';

/** Almacenamiento de objetos en memoria (equivale a un bucket S3). */
export class MemoryStorage implements StorageConnector {
  readonly driver: string = 'memory';
  private readonly objects = new Map<string, Buffer>();

  constructor(readonly bucket = 'qalidai-memoria') {}

  put(key: string, body: Buffer | string): Promise<string> {
    this.objects.set(key, Buffer.from(body));
    return Promise.resolve(`s3://${this.bucket}/${key}`);
  }

  get(key: string): Promise<Buffer | undefined> {
    return Promise.resolve(this.objects.get(key));
  }

  list(prefix = ''): Promise<string[]> {
    return Promise.resolve(
      [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort((a, b) => a.localeCompare(b)),
    );
  }
}
