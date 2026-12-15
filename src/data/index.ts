import { z } from 'zod';
import { loadData, pick } from './loader';

/** Esquemas y accesos a los datos externos. Los escenarios Gherkin usan los alias (claves) de estos archivos. */
const Credentials = z.object({ username: z.string(), password: z.string() });
const Customer = z.object({ firstName: z.string(), lastName: z.string(), postalCode: z.string() });

const UsersSchema = z.record(z.string(), Credentials);
const ProductsSchema = z.record(z.string(), z.string().min(1));
const MessagesSchema = z.record(z.string(), z.record(z.string(), z.string()));
const CheckoutSchema = z.object({ taxRate: z.number().min(0), clientes: z.record(z.string(), Customer) });
const ApiSchema = z.object({
  auth: z.record(z.string(), Credentials),
  productos: z.object({
    idInexistente: z.number().int(),
    busquedas: z.record(z.string(), z.string().min(1)),
    paginas: z.record(
      z.string(),
      z.object({ limit: z.number().int().positive(), skip: z.number().int().min(0) }),
    ),
  }),
  carritos: z.object({
    ids: z.record(z.string(), z.union([z.number().int(), z.string().min(1)])),
    nuevos: z.record(
      z.string(),
      z.object({
        userId: z.number().int().positive().optional(),
        products: z.array(
          z.object({ id: z.number().int().positive(), quantity: z.number().int().positive() }),
        ),
      }),
    ),
    toleranciaTotales: z.number().positive(),
  }),
  seguridad: z.object({
    tokens: z.record(z.string(), z.string().min(1)),
    mensajes: z.object({ sinToken: z.string().min(1), credencialesInvalidas: z.string().min(1) }),
  }),
});

const Cliente = z.object({
  email: z.email(),
  name: z.string().min(1),
  password: z.string().min(8),
  role: z.enum(['customer', 'admin']),
  locale: z.string().min(2),
  timezone: z.string().min(1),
});
const Producto = z.object({
  sku: z.string().min(1),
  name: z.string().min(1),
  price: z.number().min(0),
  stock: z.number().int().min(0),
});
/** Datos del servicio de referencia y de las pruebas de integración (SCRUM-68..75). */
const IntegracionSchema = z.object({
  clientes: z.record(z.string(), Cliente),
  productos: z.record(z.string(), Producto),
  tarjetas: z.record(z.string(), z.string().regex(/^\d{16}$/)),
  entradas: z.record(z.string(), z.string().min(1)),
  formatos: z.object({
    montos: z.record(z.string(), z.string()),
    fechas: z.record(z.string(), z.string()),
    fechaOrdenUtc: z.iso.datetime(),
    ordenAlfabetico: z.array(z.string()),
    /** Texto que identifica el idioma del asunto del correo de confirmación. */
    asuntoCorreo: z.record(z.string(), z.string().min(1)),
  }),
  reglas: z.object({
    moneda: z.string().length(3),
    cantidadMaxima: z.number().int().positive(),
    intentosLoginPorMinuto: z.number().int().positive(),
    otpVigenciaSegundos: z.number().int().positive(),
    circuito: z.object({
      fallos: z.number().int().positive(),
      enfriamientoSegundos: z.number().int().positive(),
    }),
    umbralAlertaErrores: z.number().min(0).max(1),
    tiempoMaximoConsistenciaMs: z.number().int().positive(),
  }),
  seguimiento: z.url(),
});

export type Cliente = z.infer<typeof Cliente>;
export type Producto = z.infer<typeof Producto>;
export type Integracion = z.infer<typeof IntegracionSchema>;

/** App nativa (escenarios @native, WebdriverIO + Appium): usuarios, textos y mensajes que muestra la app. */
const NativeSchema = z.object({
  usuarios: z.record(z.string(), z.object({ email: z.string().min(1), password: z.string().min(1) })),
  textos: z.record(z.string(), z.string().min(1)),
  mensajes: z.record(z.string(), z.string().min(1)),
});

const CatalogSchema = z.object({ productoInexistenteId: z.number().int() });

export type Credentials = z.infer<typeof Credentials>;
export type Customer = z.infer<typeof Customer>;

export const data = {
  user: (alias: string) => pick(loadData('users', UsersSchema), alias, 'users'),
  product: (alias: string) => pick(loadData('products', ProductsSchema), alias, 'products'),
  message: (group: string, alias: string) =>
    pick(pick(loadData('messages', MessagesSchema), group, 'messages'), alias, `messages.${group}`),
  customer: (alias: string) => pick(loadData('checkout', CheckoutSchema).clientes, alias, 'checkout'),
  taxRate: () => loadData('checkout', CheckoutSchema).taxRate,
  api: () => loadData('api', ApiSchema),
  catalog: () => loadData('catalog', CatalogSchema),
  integracion: () => loadData('integracion', IntegracionSchema),
  cliente: (alias: string) =>
    pick(loadData('integracion', IntegracionSchema).clientes, alias, 'integracion.clientes'),
  producto: (alias: string) =>
    pick(loadData('integracion', IntegracionSchema).productos, alias, 'integracion.productos'),
  tarjeta: (alias: string) =>
    pick(loadData('integracion', IntegracionSchema).tarjetas, alias, 'integracion.tarjetas'),
  nativo: {
    usuario: (alias: string) => pick(loadData('native', NativeSchema).usuarios, alias, 'native.usuarios'),
    texto: (alias: string) => pick(loadData('native', NativeSchema).textos, alias, 'native.textos'),
    mensaje: (alias: string) => pick(loadData('native', NativeSchema).mensajes, alias, 'native.mensajes'),
  },
  entrada: (alias: string) =>
    pick(loadData('integracion', IntegracionSchema).entradas, alias, 'integracion.entradas'),
};
