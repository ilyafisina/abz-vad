import type { Role } from '@/types';

/**
 * Документация пользователя публикуется отдельно, в репозитории abz-vad-docs (GitHub Pages).
 * Приложение загружает оттуда app-index.json — список разделов с ролями, — поэтому
 * новые страницы появляются в «Справке» без обновления приложения.
 */
export const DOCS_BASE_URL = 'https://ilyafisina.github.io/abz-vad-docs/';
export const DOCS_INDEX_URL = `${DOCS_BASE_URL}app-index.json`;

export type DocGroup = 'role' | 'general' | 'guide';

export interface DocSection {
  id: string;
  group: DocGroup;
  title: string;
  description: string;
  /** Путь относительно DOCS_BASE_URL, например guide-stock.md */
  path: string;
  roles: Role[];
}

export interface DocsIndex {
  version: number;
  title: string;
  sections: DocSection[];
}

const ALL: Role[] = ['WAREHOUSEMAN', 'MANAGER', 'ADMIN'];

/** Встроенная копия индекса — если сайт недоступен (нет интернета), меню всё равно работает. */
export const FALLBACK_DOCS_INDEX: DocsIndex = {
  version: 2,
  title: 'Справка АБЗ-ВАД',
  sections: [
    { id: 'role-warehouseman', group: 'role', title: 'Руководство кладовщика', description: 'Ежедневные задачи: приёмка, выдача, заявки, перемещения', path: 'role-warehouseman.md', roles: ['WAREHOUSEMAN'] },
    { id: 'role-manager', group: 'role', title: 'Руководство менеджера', description: 'Согласование заявок и списаний, контроль складов', path: 'role-manager.md', roles: ['MANAGER'] },
    { id: 'role-admin', group: 'role', title: 'Руководство администратора', description: 'Снабжение, пользователи, склады, номенклатура', path: 'role-admin.md', roles: ['ADMIN'] },
    { id: 'start', group: 'general', title: 'Начало работы', description: 'Вход, адрес сервера, главный экран, профиль', path: 'getting-started.md', roles: ALL },
    { id: 'stock', group: 'guide', title: 'Остатки и движение товара', description: 'Остатки, карточка товара, карточка учёта движения', path: 'guide-stock.md', roles: ALL },
    { id: 'scanner', group: 'guide', title: 'Сканер кодов', description: 'Поиск товара по коду АБПХ, штрихкоду, QR-коду', path: 'guide-scanner.md', roles: ALL },
    { id: 'requests', group: 'guide', title: 'Заявки и закупки', description: 'От потребности до поставки: статусы и действия', path: 'guide-requests.md', roles: ALL },
    { id: 'receipt', group: 'guide', title: 'Поступление по накладной', description: 'Приёмка по заявке и внеплановый приход', path: 'guide-receipt.md', roles: ['WAREHOUSEMAN', 'ADMIN'] },
    { id: 'expense', group: 'guide', title: 'Выдача и списание', description: 'Виды выдачи, получатели, списание с согласованием', path: 'guide-expense.md', roles: ALL },
    { id: 'transfers', group: 'guide', title: 'Перемещения', description: 'Создание, одобрение, отправка, приёмка с расхождениями', path: 'guide-transfers.md', roles: ALL },
    { id: 'inventory', group: 'guide', title: 'Инвентаризация', description: 'Сверка факта с учётом и корректировка', path: 'guide-inventory.md', roles: ['WAREHOUSEMAN', 'ADMIN'] },
    { id: 'reports', group: 'guide', title: 'Отчёты', description: 'Отчёты за период, выгрузка в PDF, Excel, CSV', path: 'guide-reports.md', roles: ['MANAGER', 'ADMIN'] },
    { id: 'notifications', group: 'guide', title: 'Уведомления', description: 'Какие события приходят и кому', path: 'guide-notifications.md', roles: ALL },
    { id: 'faq', group: 'general', title: 'Вопросы и проблемы', description: 'Нет соединения, нет прав, ошибка в документе', path: 'faq.md', roles: ALL },
  ],
};

export const docUrl = (path: string) => DOCS_BASE_URL + path.replace(/^\/+/, '');

/**
 * Адрес страницы для просмотра внутри приложения: режим встраивания Docsify (?app=1 — без боковой панели)
 * и маршрут страницы без расширения .md, например …/abz-vad-docs/?app=1#/guide-stock.
 */
export const docViewUrl = (path = '') => {
  const page = path.replace(/^\/+/, '').replace(/\.md$/i, '').replace(/^README$/i, '');
  return `${DOCS_BASE_URL}?app=1#/${page}`;
};

/** Адрес относится к сайту документации (переходы по нему остаются внутри приложения). */
export const isDocsUrl = (url: string) => url.startsWith(DOCS_BASE_URL) || url === 'about:blank';
