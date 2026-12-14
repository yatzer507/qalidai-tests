import type { LogEntry, QueueConnector, QueueMessage, StorageConnector } from '../types';
import { optionalImport, required } from './support';

/**
 * Conectores de AWS: S3 (evidencia y objetos), SQS (eventos) y CloudWatch Logs (lectura de logs).
 * Credenciales por la cadena estándar del SDK (variables AWS_*, perfil, rol OIDC del CI). Región: AWS_REGION.
 * SDK opcional: npm i -D @aws-sdk/client-s3 @aws-sdk/client-sqs @aws-sdk/client-cloudwatch-logs
 */
type Send = (command: unknown) => Promise<Record<string, unknown>>;
type Ctor = new (input: Record<string, unknown>) => unknown;
interface Client {
  send: Send;
}

async function client(
  pkg: string,
  clientName: string,
): Promise<{ client: Client; mod: Record<string, Ctor> }> {
  const mod = await optionalImport<Record<string, Ctor>>(pkg);
  const ClientCtor = mod[clientName] as unknown as new (config: { region: string }) => Client;
  return { client: new ClientCtor({ region: required('AWS_REGION', 'aws') }), mod };
}

function command(mod: Record<string, Ctor>, name: string, input: Record<string, unknown>): unknown {
  const Command = mod[name];
  if (!Command) throw new Error(`El SDK no tiene el comando ${name}`);
  return new Command(input);
}

export class S3Storage implements StorageConnector {
  readonly driver: string = 's3';

  private constructor(
    private readonly s3: Client,
    private readonly mod: Record<string, Ctor>,
    private readonly bucket: string,
  ) {}

  static async connect(): Promise<S3Storage> {
    const { client: s3, mod } = await client('@aws-sdk/client-s3', 'S3Client');
    return new S3Storage(s3, mod, required('QA_S3_BUCKET', 's3'));
  }

  async put(key: string, body: Buffer | string, contentType = 'application/octet-stream'): Promise<string> {
    await this.s3.send(
      command(this.mod, 'PutObjectCommand', {
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
    return `s3://${this.bucket}/${key}`;
  }

  async get(key: string): Promise<Buffer | undefined> {
    try {
      const out = await this.s3.send(
        command(this.mod, 'GetObjectCommand', { Bucket: this.bucket, Key: key }),
      );
      const body = out.Body as { transformToByteArray(): Promise<Uint8Array> } | undefined;
      return body ? Buffer.from(await body.transformToByteArray()) : undefined;
    } catch {
      return undefined;
    }
  }

  async list(prefix = ''): Promise<string[]> {
    const out = await this.s3.send(
      command(this.mod, 'ListObjectsV2Command', { Bucket: this.bucket, Prefix: prefix }),
    );
    return ((out.Contents ?? []) as { Key?: string }[]).flatMap((o) => (o.Key ? [o.Key] : []));
  }
}

/**
 * SQS: publica y lee (sin consumir) para verificar. El consumidor real es el sistema bajo prueba, así que
 * subscribe/drain no aplican: las pruebas esperan con expect.poll a que el efecto aparezca.
 * Variables: QA_SQS_QUEUE_URL y QA_SQS_DLQ_URL (un tópico = una cola).
 */
export class SqsQueue implements QueueConnector {
  readonly driver: string = 'sqs';

  private constructor(
    private readonly sqs: Client,
    private readonly mod: Record<string, Ctor>,
  ) {}

  static async connect(): Promise<SqsQueue> {
    const { client: sqs, mod } = await client('@aws-sdk/client-sqs', 'SQSClient');
    return new SqsQueue(sqs, mod);
  }

  async publish(topic: string, message: QueueMessage): Promise<void> {
    await this.sqs.send(
      command(this.mod, 'SendMessageCommand', {
        QueueUrl: required('QA_SQS_QUEUE_URL', 'sqs'),
        MessageBody: JSON.stringify({ topic, ...message }),
        MessageAttributes: Object.fromEntries(
          Object.entries(message.headers).map(([k, v]) => [k, { DataType: 'String', StringValue: v }]),
        ),
      }),
    );
  }

  subscribe(): void {
    throw new Error('En SQS el consumidor es el sistema bajo prueba: usa expect.poll sobre su efecto');
  }

  drain(): Promise<void> {
    return Promise.resolve();
  }

  published(topic: string): Promise<QueueMessage[]> {
    return this.peek(required('QA_SQS_QUEUE_URL', 'sqs'), topic);
  }

  deadLetters(topic: string): Promise<QueueMessage[]> {
    return this.peek(required('QA_SQS_DLQ_URL', 'sqs'), topic);
  }

  private async peek(queueUrl: string, topic: string): Promise<QueueMessage[]> {
    const out = await this.sqs.send(
      command(this.mod, 'ReceiveMessageCommand', {
        QueueUrl: queueUrl,
        MaxNumberOfMessages: 10,
        VisibilityTimeout: 0,
      }),
    );
    return ((out.Messages ?? []) as { Body?: string }[])
      .map((m) => JSON.parse(m.Body ?? '{}') as QueueMessage & { topic?: string })
      .filter((m) => !m.topic || m.topic === topic);
  }
}

/** Lectura de logs en CloudWatch Logs (grupo QA_CLOUDWATCH_LOG_GROUP), filtrando por trace id. */
export async function cloudWatchLogs(filter: { traceId?: string }): Promise<string[]> {
  const { client: logs, mod } = await client('@aws-sdk/client-cloudwatch-logs', 'CloudWatchLogsClient');
  const out = await logs.send(
    command(mod, 'FilterLogEventsCommand', {
      logGroupName: required('QA_CLOUDWATCH_LOG_GROUP', 'cloudwatch'),
      startTime: Date.now() - 60 * 60 * 1000,
      ...(filter.traceId ? { filterPattern: `"${filter.traceId}"` } : {}),
    }),
  );
  return ((out.events ?? []) as { message?: string }[]).flatMap((e) => (e.message ? [e.message] : []));
}

export const parseLogLines = (lines: string[]): LogEntry[] =>
  lines.flatMap((line) => {
    try {
      return [JSON.parse(line) as LogEntry];
    } catch {
      return [];
    }
  });
