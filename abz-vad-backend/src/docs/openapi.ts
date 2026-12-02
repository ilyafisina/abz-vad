/**
 * OpenAPI 3.1 — документация REST API (ТЗ, п. 18.6). Доступна по /api/docs.
 * Единый формат ответа: { success: true, data, meta? } | { success: false, error: { code, message, details? } }.
 */
type Op = { tag: string; summary: string; roles?: string; idempotent?: boolean; body?: boolean };

const ops: Record<string, Record<string, Op>> = {
  '/auth/login': { post: { tag: 'Авторизация', summary: 'Вход по логину и паролю (лимит 10 попыток / 15 мин)', body: true } },
  '/auth/refresh': { post: { tag: 'Авторизация', summary: 'Обновление пары токенов (ротация refresh-токена)', body: true } },
  '/auth/logout': { post: { tag: 'Авторизация', summary: 'Выход: отзыв refresh-токена', body: true } },
  '/auth/me': { get: { tag: 'Авторизация', summary: 'Текущий пользователь, роль и склады' } },
  '/auth/change-password': { post: { tag: 'Авторизация', summary: 'Смена пароля (завершает все сессии)', body: true } },

  '/users': {
    get: { tag: 'Пользователи', summary: 'Список пользователей', roles: 'ADMIN' },
    post: { tag: 'Пользователи', summary: 'Создание пользователя', roles: 'ADMIN', body: true },
  },
  '/users/{id}': {
    get: { tag: 'Пользователи', summary: 'Пользователь', roles: 'ADMIN' },
    patch: { tag: 'Пользователи', summary: 'Редактирование (в т.ч. сброс пароля)', roles: 'ADMIN', body: true },
  },
  '/users/{id}/status': { patch: { tag: 'Пользователи', summary: 'Блокировка / активация', roles: 'ADMIN', body: true } },
  '/users/{id}/role': { patch: { tag: 'Пользователи', summary: 'Смена роли', roles: 'ADMIN', body: true } },
  '/users/{id}/warehouses': { put: { tag: 'Пользователи', summary: 'Назначение складов', roles: 'ADMIN', body: true } },

  '/sites': {
    get: { tag: 'Склады', summary: 'Площадки (в пределах прав)' },
    post: { tag: 'Склады', summary: 'Создание площадки', roles: 'ADMIN', body: true },
  },
  '/warehouses': {
    get: { tag: 'Склады', summary: 'Доступные склады; ?scope=destinations — справочник получателей' },
    post: { tag: 'Склады', summary: 'Создание склада', roles: 'ADMIN', body: true },
  },
  '/warehouses/{id}': {
    get: { tag: 'Склады', summary: 'Склад' },
    patch: { tag: 'Склады', summary: 'Изменение / деактивация склада', roles: 'ADMIN', body: true },
  },

  '/categories': {
    get: { tag: 'Номенклатура', summary: 'Категории' },
    post: { tag: 'Номенклатура', summary: 'Создание категории', roles: 'ADMIN', body: true },
  },
  '/products': {
    get: { tag: 'Номенклатура', summary: 'Товары: ?search, ?categoryId, пагинация' },
    post: { tag: 'Номенклатура', summary: 'Создание товара', roles: 'ADMIN', body: true },
  },
  '/products/{id}': {
    get: { tag: 'Номенклатура', summary: 'Карточка товара' },
    patch: { tag: 'Номенклатура', summary: 'Редактирование товара', roles: 'ADMIN', body: true },
  },
  '/products/code/{code}': { get: { tag: 'Номенклатура', summary: 'Поиск по коду АБПХ или штрихкоду' } },

  '/stocks': { get: { tag: 'Остатки', summary: 'Остатки: ?warehouseId, ?categoryId, ?search, ?sort, ?lowStock' } },
  '/stocks/{warehouseId}': { get: { tag: 'Остатки', summary: 'Остатки склада' } },
  '/stocks/product/{productId}': { get: { tag: 'Остатки', summary: 'Остатки товара по доступным складам' } },
  '/stocks/product/{productId}/movements': {
    get: { tag: 'Остатки', summary: 'Движение товара: ?warehouseId, ?dateFrom, ?dateTo → начальный остаток, движения с нарастающим остатком, итоги, ожидаемые поступления' },
  },

  '/operations': { get: { tag: 'Операции', summary: 'История: ?type, ?warehouseId, ?productId, ?userId, ?dateFrom, ?dateTo' } },
  '/operations/{id}': { get: { tag: 'Операции', summary: 'Детали операции' } },
  '/operations/receipt': { post: { tag: 'Операции', summary: 'Внеплановый приход по накладной (№, дата, поставщик)', roles: 'WAREHOUSEMAN, ADMIN', idempotent: true, body: true } },
  '/operations/expense': {
    post: { tag: 'Операции', summary: 'Выдача по виду (в производство / ремонт / сотруднику / прочее) или списание (уходит на согласование)', roles: 'WAREHOUSEMAN, ADMIN', idempotent: true, body: true },
  },
  '/operations/adjustment': { post: { tag: 'Операции', summary: 'Корректировка (количества со знаком)', roles: 'ADMIN', idempotent: true, body: true } },
  '/operations/{id}/approve': { post: { tag: 'Операции', summary: 'Утвердить списание (резерв списывается)', roles: 'MANAGER, ADMIN' } },
  '/operations/{id}/reject': { post: { tag: 'Операции', summary: 'Отклонить списание (резерв снимается)', roles: 'MANAGER, ADMIN', body: true } },

  '/transfers': {
    get: { tag: 'Перемещения', summary: 'Список: ?status, ?warehouseId' },
    post: { tag: 'Перемещения', summary: 'Создание (черновик)', roles: 'WAREHOUSEMAN, MANAGER', idempotent: true, body: true },
  },
  '/transfers/{id}': { get: { tag: 'Перемещения', summary: 'Детали' } },
  '/transfers/{id}/submit': { post: { tag: 'Перемещения', summary: 'На согласование (автор)' } },
  '/transfers/{id}/approve': { post: { tag: 'Перемещения', summary: 'Одобрение + резерв у отправителя', roles: 'MANAGER, ADMIN' } },
  '/transfers/{id}/reject': { post: { tag: 'Перемещения', summary: 'Отклонение с причиной', roles: 'MANAGER, ADMIN', body: true } },
  '/transfers/{id}/ship': { post: { tag: 'Перемещения', summary: 'Отправка: списание резерва, «В пути»', roles: 'WAREHOUSEMAN (отправитель)', idempotent: true } },
  '/transfers/{id}/receive': { post: { tag: 'Перемещения', summary: 'Приёмка с фактическими количествами', roles: 'WAREHOUSEMAN (получатель)', idempotent: true, body: true } },
  '/transfers/{id}/cancel': { post: { tag: 'Перемещения', summary: 'Отмена (снимает резерв)', body: true } },

  '/requests': {
    get: { tag: 'Заявки', summary: 'Список: ?status, ?warehouseId, ?inbox=true (требуют моего действия)' },
    post: { tag: 'Заявки', summary: 'Создание черновика (позиции из справочника или новые текстом)', idempotent: true, body: true },
  },
  '/requests/{id}': {
    get: { tag: 'Заявки', summary: 'Детали: позиции с полученным количеством, история, накладные, перемещения' },
    put: { tag: 'Заявки', summary: 'Правка черновика (автор)', body: true },
  },
  '/requests/{id}/submit': { post: { tag: 'Заявки', summary: 'Отправка: кладовщик → на согласование; менеджер/админ → в снабжение' } },
  '/requests/{id}/approve': { post: { tag: 'Заявки', summary: 'Согласовать закупку → в снабжение', roles: 'MANAGER, ADMIN' } },
  '/requests/{id}/fulfil-transfer': { post: { tag: 'Заявки', summary: 'Обеспечить перемещением с другого склада (резерв)', roles: 'MANAGER, ADMIN', body: true } },
  '/requests/{id}/return': { post: { tag: 'Заявки', summary: 'Вернуть на доработку с причиной', roles: 'MANAGER, ADMIN', body: true } },
  '/requests/{id}/reject': { post: { tag: 'Заявки', summary: 'Отклонить с причиной', roles: 'MANAGER, ADMIN', body: true } },
  '/requests/{id}/items/{itemId}/link': { patch: { tag: 'Заявки', summary: 'Снабжение: привязать позицию к карточке товара', roles: 'ADMIN', body: true } },
  '/requests/{id}/order': { post: { tag: 'Заявки', summary: 'Снабжение: заказано у поставщика → ожидается поставка', roles: 'ADMIN', body: true } },
  '/requests/{id}/receive': { post: { tag: 'Заявки', summary: 'Поступление по накладной (частичное допускается)', roles: 'WAREHOUSEMAN, ADMIN', idempotent: true, body: true } },
  '/requests/{id}/close': { post: { tag: 'Заявки', summary: 'Закрыть с недопоставкой (причина)', roles: 'MANAGER, ADMIN', body: true } },
  '/requests/{id}/cancel': { post: { tag: 'Заявки', summary: 'Отмена (автор)' } },

  '/inventory-checks': {
    get: { tag: 'Инвентаризация', summary: 'Список' },
    post: { tag: 'Инвентаризация', summary: 'Создание', roles: 'WAREHOUSEMAN, ADMIN', idempotent: true, body: true },
  },
  '/inventory-checks/{id}': { get: { tag: 'Инвентаризация', summary: 'Детали' } },
  '/inventory-checks/{id}/items': { patch: { tag: 'Инвентаризация', summary: 'Ввод фактических количеств', roles: 'WAREHOUSEMAN, ADMIN', body: true } },
  '/inventory-checks/{id}/complete': { post: { tag: 'Инвентаризация', summary: 'Подтверждение: корректировка остатков', roles: 'WAREHOUSEMAN, ADMIN', idempotent: true } },
  '/inventory-checks/{id}/cancel': { post: { tag: 'Инвентаризация', summary: 'Отмена', roles: 'WAREHOUSEMAN, ADMIN' } },

  '/notifications': { get: { tag: 'Уведомления', summary: 'Мои уведомления: ?unreadOnly' } },
  '/notifications/{id}/read': { patch: { tag: 'Уведомления', summary: 'Прочитать' } },
  '/notifications/read-all': { patch: { tag: 'Уведомления', summary: 'Прочитать все' } },
  '/notifications/push-token': { post: { tag: 'Уведомления', summary: 'Регистрация Expo push-токена', body: true } },

  '/dashboard/summary': { get: { tag: 'Отчёты', summary: 'Сводка для главного экрана (по роли)' } },
  '/reports/{kind}': { get: { tag: 'Отчёты', summary: 'kind: stocks | operations | transfers | requests | inventory', roles: 'MANAGER, ADMIN' } },
  '/reports/{kind}/export': { get: { tag: 'Отчёты', summary: 'Экспорт ?format=csv|xlsx → одноразовая ссылка', roles: 'MANAGER, ADMIN' } },
  '/audit': { get: { tag: 'Аудит', summary: 'Журнал аудита', roles: 'ADMIN' } },
};

const paths: Record<string, Record<string, unknown>> = {};
for (const [path, methods] of Object.entries(ops)) {
  paths[path] = {};
  for (const [method, op] of Object.entries(methods)) {
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: m[1] === 'code' || m[1] === 'kind' ? 'string' : 'integer' } }));
    if (op.idempotent) params.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } } as never);
    paths[path][method] = {
      tags: [op.tag],
      summary: op.summary,
      description: [op.roles ? `Роли: ${op.roles}` : null, op.idempotent ? 'Требует заголовок Idempotency-Key (UUID).' : null].filter(Boolean).join('\n\n') || undefined,
      security: path === '/auth/login' || path === '/auth/refresh' ? [] : [{ bearer: [] }],
      parameters: params,
      requestBody: op.body ? { content: { 'application/json': { schema: { type: 'object' } } } } : undefined,
      responses: {
        200: { description: 'Успех', content: { 'application/json': { schema: { $ref: '#/components/schemas/Success' } } } },
        400: { description: 'Ошибка валидации', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        401: { description: 'Не авторизован' },
        403: { description: 'Недостаточно прав / нет доступа к складу' },
        409: { description: 'Конфликт: недостаточно остатка, недопустимый статус' },
      },
    };
  }
}

export const openApiSpec = {
  openapi: '3.1.0',
  info: { title: 'АБЗ-ВАД API', version: '1.0.0', description: 'REST API складского учёта асфальтобетонного завода' },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Success: {
        type: 'object',
        properties: {
          success: { const: true },
          data: {},
          meta: { type: 'object', properties: { page: { type: 'integer' }, pageSize: { type: 'integer' }, total: { type: 'integer' } } },
        },
      },
      Error: {
        type: 'object',
        properties: {
          success: { const: false },
          error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} } },
        },
      },
    },
  },
  paths,
};
