import { Prisma } from '../../generated/prisma/client.js';

export const Decimal = Prisma.Decimal;
export type DecimalValue = Prisma.Decimal;

/** Количество как строка без лишних нулей (DECIMAL → JSON без потери точности). */
export function qty(value: Prisma.Decimal | string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return new Prisma.Decimal(value).toFixed(3).replace(/\.?0+$/, '') || '0';
}

export function dec(value: Prisma.Decimal | string | number): Prisma.Decimal {
  return new Prisma.Decimal(value);
}
