# Conectores: BD, colas, correo, pagos, almacenamiento, trazas y fallos

Las pruebas de integración (`@db @events @email @payments @observability @resilience @contract @i18n` y `@security` de
SCRUM-70) no hablan con ningún sistema directamente: usan **conectores** con una interfaz común
(`src/connectors/types.ts`). Cada conector tiene un driver **en memoria** (por defecto, sin red, corre en cualquier CI) y
uno o más drivers **reales**. Cambiar de mock a real es configuración, no código: los `.feature` y los pasos no cambian.

```text
Gherkin -> pasos -> fixtures `shop` + `connectors` -> driver memory | postgres | sqs | s3 | mailpit | stripe | otel | toxiproxy
```

## Elegir el driver

En `config/environments/<ambiente>.json`, bloque `connectors`, o con una variable `QA_CONNECTOR_<NOMBRE>` que gana:

| Conector                | Drivers               | Variable para elegir     | Variables del driver real                                                                           |
| ----------------------- | --------------------- | ------------------------ | --------------------------------------------------------------------------------------------------- |
| `sut` (API bajo prueba) | `memory`, `http`      | `QA_CONNECTOR_SUT`       | `SHOP_API_URL`                                                                                      |
| `db`                    | `memory`, `postgres`  | `QA_CONNECTOR_DB`        | `DATABASE_URL`                                                                                      |
| `queue`                 | `memory`, `sqs`       | `QA_CONNECTOR_QUEUE`     | `AWS_REGION`, `QA_SQS_QUEUE_URL`, `QA_SQS_DLQ_URL`                                                  |
| `storage`               | `memory`, `s3`        | `QA_CONNECTOR_STORAGE`   | `AWS_REGION`, `QA_S3_BUCKET`                                                                        |
| `mail`                  | `memory`, `mailpit`   | `QA_CONNECTOR_MAIL`      | `MAILPIT_URL`, `QA_MAIL_FROM`                                                                       |
| `payments`              | `memory`, `stripe`    | `QA_CONNECTOR_PAYMENTS`  | `STRIPE_API_URL`, `STRIPE_API_KEY` (solo `sk_test_`), `STRIPE_WEBHOOK_SECRET`                       |
| `telemetry`             | `memory`, `otel`      | `QA_CONNECTOR_TELEMETRY` | `JAEGER_URL`; logs con `QA_LOG_SOURCE=cloudwatch` (`QA_CLOUDWATCH_LOG_GROUP`) o `loki` (`LOKI_URL`) |
| `faults`                | `memory`, `toxiproxy` | `QA_CONNECTOR_FAULTS`    | `TOXIPROXY_URL`, `TOXIPROXY_PROXIES` (`db=postgres,payments=stripe`)                                |
| `design`                | `memory`, `figma`     | `QA_CONNECTOR_DESIGN`    | `FIGMA_API_URL` (`https://api.figma.com`), `FIGMA_TOKEN` (solo lectura), `FIGMA_FILE_KEY`           |

```bash
npm run test:integracion                                   # todo en memoria
QA_CONNECTOR_DB=postgres DATABASE_URL=postgres://... npm run test:integracion -- --grep @db
QA_CONNECTOR_SUT=http SHOP_API_URL=https://api.mi-tienda.test npm run test:integracion
```

Los SDK de los drivers reales son opcionales y se cargan solo si se eligen. Instálalos donde los uses:

```bash
npm i -D pg @aws-sdk/client-s3 @aws-sdk/client-sqs @aws-sdk/client-cloudwatch-logs
```

Mailpit, Stripe, Jaeger, Loki y Toxiproxy usan su API HTTP (sin SDK).

## Servicio de referencia

Mientras no haya un producto real con base de datos, `src/sut/shop-service.ts` es una tienda simulada que implementa los
controles que piden SCRUM-68 a SCRUM-76 (transacciones, bloqueo optimista, idempotencia, reintentos, circuit breaker,
JWT, BOLA/BFLA, límites, escape, webhooks firmados, cola con DLQ, outbox de correos, trazas W3C, i18n). Corre sobre los
mismos conectores, así que con `QA_CONNECTOR_DB=postgres` el servicio de referencia escribe en un Postgres de verdad.
Con un producto real se usa `QA_CONNECTOR_SUT=http` y el servicio de referencia queda fuera.

`npm run mutacion:sistema` apaga cada control del servicio (`QA_SUT_MUTANTE`) y mide si la suite lo detecta
(job semanal en `mutation.yml`, junto con los usuarios con fallos de saucedemo).

## Recetas

### Postgres efímero (local o CI)

```bash
docker run -d --name qa-pg -e POSTGRES_PASSWORD=qa -p 5432:5432 postgres:17
export QA_CONNECTOR_DB=postgres DATABASE_URL=postgres://postgres:qa@localhost:5432/postgres QA_DB_EFIMERA=1
npm run test:integracion -- --grep @db
```

En GitHub Actions, un `services: postgres:` en el job hace lo mismo. Con Testcontainers (`@testcontainers/postgresql`) el
contenedor se levanta desde la prueba. Las migraciones (`src/connectors/schema.ts`) se aplican solas al conectar y se
registran en `qa_migrations`. Los pasos destructivos (migrar hacia atrás, restaurar, cortar la BD) **solo** corren con
`memory` o con `QA_DB_EFIMERA=1`.

### AWS (S3, SQS, CloudWatch Logs)

Credenciales por la cadena estándar del SDK (`AWS_PROFILE`, variables o rol). En GitHub Actions, OIDC sin claves:
`aws-actions/configure-aws-credentials` con `role-to-assume` y `permissions: id-token: write`. Usa un bucket y colas
exclusivos de pruebas, y una política de IAM de mínimo privilegio. Para local sin cuenta: LocalStack (`AWS_ENDPOINT_URL`).

### Correo, pagos, trazas y fallos

- **Mailpit** (`axllent/mailpit`, puertos 1025 SMTP y 8025 API): la app envía por SMTP y la prueba lee por la API.
- **Stripe** en modo prueba: tarjetas de prueba de `data/<ambiente>/integracion.json`; el driver rechaza claves `sk_live_`.
- **Jaeger o Tempo** para trazas (el driver consulta `/api/traces/<id>`); **Loki** o **CloudWatch Logs** para logs.
- **Toxiproxy** delante de cada dependencia: `faults.inject('db', 'timeout')` agrega latencia, `down` corta el proxy.

## Agentes y servidores MCP

El agente `agt-exe-svc-integration` escribe y corre estas pruebas. Para **explorar** un sistema real (ver el esquema, buscar
datos, leer logs) puede usar servidores MCP de solo lectura; hay un ejemplo en `.mcp.connectors.example.json`
([postgres-mcp](https://github.com/crystaldba/postgres-mcp) en modo restringido, y los servidores de AWS Labs
[aws-api](https://awslabs.github.io/mcp/servers/aws-api-mcp-server) y
[cloudwatch](https://awslabs.github.io/mcp/servers/cloudwatch-mcp-server)). No están activos por defecto: cópialos a
`.mcp.json` en tu máquina con credenciales de solo lectura. Las aserciones siempre van por los conectores.

## Diseño (Figma)

El conector `design` (`src/connectors/design.ts`) lee un frame y lo convierte en un digest de texto en tres capas:
contenido (textos), tokens (colores y tipografías) y estructura (componentes con nombre). Con `memory` lee
`design/mock/*.figma.json`, que tiene la misma forma que la respuesta de `GET /v1/files/:key/nodes` de Figma, así que el
mismo código sirve para el mock y para Figma real. Las pantallas se registran en `design/pantallas.json`.

```bash
npm run design:ingest            # design/digests/<pantalla>.json (va al repo)
npm run design:check             # compara la pantalla real y deja borradores de bug de diseño
QA_CONNECTOR_DESIGN=figma FIGMA_API_URL=https://api.figma.com FIGMA_TOKEN=... FIGMA_FILE_KEY=... npm run design:ingest
```

El token de Figma debe ser personal de solo lectura (`file_content:read`) y va como secreto, nunca en el repo.

## Agregar un driver

1. Implementa la interfaz en `src/connectors/real/<nombre>.ts` (importa el SDK con `optionalImport`).
2. Regístralo en `src/connectors/index.ts` y agrega el valor al enum de `src/config/env.ts` y
   `config/environments/environment.schema.json`.
3. Documenta sus variables en la tabla de arriba. Las pruebas existentes deben pasar sin cambios.
