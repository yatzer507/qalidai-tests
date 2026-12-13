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
};
