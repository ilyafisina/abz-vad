import type { RoleName } from '../../generated/prisma/client.js';

export interface AuthUser {
  id: number;
  role: RoleName;
  fullName: string;
  /** Разрешённые склады. null — глобальный доступ (администратор). */
  warehouseIds: number[] | null;
}

declare global {
  namespace Express {
    interface Request {
      /** Пользователь из проверенного JWT + актуальные данные из БД. */
      user?: AuthUser;
      /** Результат валидации validate()-middleware. */
      valid: {
        body: any;
        query: any;
        params: any;
      };
    }
  }
}

export {};
