import { Router, type Request, type Response } from 'express';

import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { created, ok } from '../../utils/http.js';
import { paginationSchema } from '../../utils/pagination.js';
import * as service from './users.service.js';
import { createUserSchema, roleSchema, statusSchema, updateUserSchema, warehousesSchema } from './users.schema.js';

/** Контроллер пользователей: только разбор HTTP, логика — в users.service. */
const c = {
  list: async (req: Request, res: Response) => {
    const r = await service.list(req.valid.query);
    ok(res, r.items, r.meta);
  },
  byId: async (req: Request, res: Response) => ok(res, await service.byId(req.valid.params.id)),
  create: async (req: Request, res: Response) => created(res, await service.create(req.user!, req.valid.body, req.ip)),
  update: async (req: Request, res: Response) => ok(res, await service.update(req.user!, req.valid.params.id, req.valid.body, req.ip)),
  status: async (req: Request, res: Response) =>
    ok(res, await service.setStatus(req.user!, req.valid.params.id, req.valid.body.isActive, req.ip)),
  role: async (req: Request, res: Response) => ok(res, await service.setRole(req.user!, req.valid.params.id, req.valid.body.role, req.ip)),
  warehouses: async (req: Request, res: Response) =>
    ok(res, await service.setWarehouses(req.user!, req.valid.params.id, req.valid.body.warehouseIds, req.ip)),
};

export const usersRouter = Router();
usersRouter.use(requireRole('ADMIN'));

usersRouter.get('/', validate({ query: paginationSchema }), c.list);
usersRouter.get('/:id', validate({ params: idParams }), c.byId);
usersRouter.post('/', validate({ body: createUserSchema }), c.create);
usersRouter.patch('/:id', validate({ params: idParams, body: updateUserSchema }), c.update);
usersRouter.patch('/:id/status', validate({ params: idParams, body: statusSchema }), c.status);
usersRouter.patch('/:id/role', validate({ params: idParams, body: roleSchema }), c.role);
usersRouter.put('/:id/warehouses', validate({ params: idParams, body: warehousesSchema }), c.warehouses);
