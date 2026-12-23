import { z } from 'zod';

/**
 * A decimal string with up to 2 places. Postgres rounds a third place without
 * an error and accepts `NaN`, so both stop here.
 */
const decimal = (integerDigits: number) =>
  z
    .string()
    .regex(
      new RegExp(`^\\d{1,${integerDigits}}(\\.\\d{1,2})?$`),
      'Escribí un número válido, con hasta 2 decimales',
    );
const aboveZero = (integerDigits: number) =>
  decimal(integerDigits).regex(/[1-9]/, 'Tiene que ser mayor que 0');

/** The sizes of the `numeric` columns. */
export const hours = aboveZero(6);
export const rate = aboveZero(10);
/** A student price or a package can be free. */
export const price = decimal(10);

/** What a person types: a phone keyboard in Spanish can have only a comma. */
export const typed = (amount: z.ZodString) =>
  z
    .string()
    .trim()
    .min(1, 'Requerido')
    .transform((text) => text.replace(',', '.'))
    .pipe(amount);
