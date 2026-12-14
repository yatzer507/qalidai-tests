/** Formatos y textos por configuración regional del servicio simulado. */
export const money = (amount: number, currency: string, locale: string) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);

export const dateTime = (epochMs: number, locale: string, timeZone: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(epochMs);

export const byName = (locale: string) => {
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  return (a: { name: string }, b: { name: string }) => collator.compare(a.name, b.name);
};

type Template = Record<'subject' | 'greeting' | 'order' | 'total' | 'tracking' | 'otp', string>;

const TEMPLATES: Record<string, Template> = {
  es: {
    subject: 'Confirmación de tu orden {orderId}',
    greeting: 'Hola {name}, gracias por tu compra.',
    order: 'Número de orden: {orderId}',
    total: 'Total: {total}',
    tracking: 'Sigue tu pedido aquí: {trackingUrl}',
    otp: 'Tu código de verificación es {code}. Vence en 5 minutos.',
  },
  en: {
    subject: 'Your order {orderId} is confirmed',
    greeting: 'Hi {name}, thanks for your purchase.',
    order: 'Order number: {orderId}',
    total: 'Total: {total}',
    tracking: 'Track your order here: {trackingUrl}',
    otp: 'Your verification code is {code}. It expires in 5 minutes.',
  },
};

export function text(locale: string, key: keyof Template, vars: Record<string, string>): string {
  const template = (TEMPLATES[locale.slice(0, 2)] ?? TEMPLATES.es)?.[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_m, name: string) => vars[name] ?? `{${name}}`);
}
