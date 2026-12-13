import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Bucket de S3 simulado: guarda la evidencia en reports/mock-s3/<bucket>/<clave> y devuelve la URI s3:// que
 * tendría en AWS. Se activa con EVIDENCE_S3=mock. Para AWS real, usa @aws-sdk/client-s3 con la misma interfaz
 * (putObject) y credenciales del ambiente; las pruebas no cambian.
 */
export class MockS3 {
  constructor(
    readonly bucket: string,
    private readonly root = path.join(process.cwd(), 'reports', 'mock-s3'),
  ) {}

  putObject(key: string, body: Buffer | string): string {
    const file = path.join(this.root, this.bucket, key);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, body);
    return `s3://${this.bucket}/${key}`;
  }
}
