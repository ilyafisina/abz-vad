import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { z } from 'zod';

import { errors } from '../utils/http.js';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Валидация входящих данных (ТЗ, п. 13.7). Результат кладётся в req.valid —
 * контроллеры работают только с проверенными и приведёнными значениями.
 */
export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const valid: Request['valid'] = { body: undefined, query: undefined, params: undefined };
    for (const part of ['body', 'query', 'params'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        return next(
          errors.validation(
            result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message })),
          ),
        );
      }
      valid[part] = result.data;
    }
    req.valid = valid;
    next();
  };
}

export const idParams = z.object({ id: z.coerce.number().int().positive() });
