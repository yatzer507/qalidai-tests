import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/** Token tipo JWT (HS256) del servicio simulado: firma, vencimiento, rechazo de alg none y revocación. */
export interface TokenClaims {
  sub: number;
  role: string;
  exp: number;
  jti: string;
}

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export class TokenService {
  private readonly revoked = new Set<string>();

  constructor(
    private readonly secret: string,
    private readonly now: () => number,
    private readonly ttlMs = 15 * 60 * 1000,
  ) {}

  issue(sub: number, role: string): string {
    const header = b64({ alg: 'HS256', typ: 'JWT' });
    const payload = b64({ sub, role, exp: this.now() + this.ttlMs, jti: randomUUID() } satisfies TokenClaims);
    return `${header}.${payload}.${this.sign(`${header}.${payload}`)}`;
  }

  /** Devuelve los claims o undefined si el token no es válido por cualquier motivo (no se explica cuál). */
  verify(token: string | undefined): TokenClaims | undefined {
    const [header, payload, signature] = (token ?? '').split('.');
    if (!header || !payload || !signature) return undefined;
    const alg = this.parse<{ alg?: string }>(header)?.alg;
    if (alg !== 'HS256') return undefined;
    const expected = Buffer.from(this.sign(`${header}.${payload}`));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return undefined;
    const claims = this.parse<TokenClaims>(payload);
    if (!claims || claims.exp <= this.now() || this.revoked.has(claims.jti)) return undefined;
    return claims;
  }

  revoke(token: string): void {
    const claims = this.verify(token);
    if (claims) this.revoked.add(claims.jti);
  }

  private sign(data: string): string {
    return createHmac('sha256', this.secret).update(data).digest('base64url');
  }

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- el llamador elige la forma esperada
  private parse<T>(part: string): T | undefined {
    try {
      return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
    } catch {
      return undefined;
    }
  }
}
