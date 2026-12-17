import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env.js';
import { openApiSpec } from './docs/openapi.js';
import { authenticate } from './middleware/auth.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { operationsRouter } from './modules/operations/operations.routes.js';
import { categoriesRouter, productsRouter } from './modules/products/products.routes.js';
import { dashboardRouter, filesRouter, reportsRouter } from './modules/reports/reports.routes.js';
import { requestsRouter } from './modules/requests/requests.routes.js';
import { stocksRouter } from './modules/stocks/stocks.routes.js';
import { transfersRouter } from './modules/transfers/transfers.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { sitesRouter, warehousesRouter } from './modules/warehouses/warehouses.routes.js';
import { logger } from './utils/logger.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // За обратным прокси (nginx) — корректный req.ip для аудита и лимитов.
  app.set('trust proxy', 1);

  // Документация подключается до helmet: строгая CSP блокирует стили Swagger UI.
  if (!env.isProd) app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: 'АБЗ-ВАД API' }));
  app.use(helmet());
  app.use(
    cors({
      // Мобильное приложение не отправляет Origin; для браузеров — только доверенные источники.
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/health' },
      serializers: { req: (req) => ({ method: req.method, url: req.url }) },
    }),
  );

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  const api = Router();
  api.use('/auth', authRouter);
  api.use('/files', filesRouter);

  // Всё ниже — только с действующим JWT.
  const secured = Router();
  secured.use(authenticate);
  secured.use('/users', usersRouter);
  secured.use('/sites', sitesRouter);
  secured.use('/warehouses', warehousesRouter);
  secured.use('/categories', categoriesRouter);
  secured.use('/products', productsRouter);
  secured.use('/stocks', stocksRouter);
  secured.use('/operations', operationsRouter);
  secured.use('/transfers', transfersRouter);
  secured.use('/requests', requestsRouter);
  secured.use('/inventory-checks', inventoryRouter);
  secured.use('/notifications', notificationsRouter);
  secured.use('/reports', reportsRouter);
  secured.use('/dashboard', dashboardRouter);
  secured.use('/audit', auditRouter);
  api.use(secured);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
