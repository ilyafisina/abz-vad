import { DOCS_INDEX_URL, FALLBACK_DOCS_INDEX, type DocsIndex } from '@/config/docs';

/**
 * Индекс документации с GitHub Pages. Это публичный статический файл, поэтому
 * запрос идёт без токена и мимо API-клиента сервера АБЗ-ВАД.
 * При любой ошибке возвращается встроенная копия — справка доступна и без интернета.
 */
export const docsApi = {
  async index(): Promise<{ index: DocsIndex; online: boolean }> {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(DOCS_INDEX_URL, { signal: ctrl.signal, headers: { 'Cache-Control': 'no-cache' } });
      clearTimeout(t);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as DocsIndex;
      if (!Array.isArray(data.sections)) throw new Error('bad index');
      return { index: data, online: true };
    } catch {
      return { index: FALLBACK_DOCS_INDEX, online: false };
    }
  },
};
