import { z } from 'zod';

/** A month as `yyyy-MM`. */
export const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);

/** The search part of the address of a person page. A bad month is dropped. */
export const monthSearch = z.object({ mes: month.optional().catch(undefined) });
