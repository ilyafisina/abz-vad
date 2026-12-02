/**
 * Проверка защиты от дублей номенклатуры: node tests/duplicates.mjs [baseUrl]
 * Ничего не создаёт: все попытки создания должны быть отклонены сервером.
 */
const BASE = process.argv[2] ?? 'http://localhost:3000/api/v1';
let failed = 0;
const check = (name, cond, extra) => {
  console.log(`  ${cond ? '✔' : '✘'} ${name}`, cond ? '' : JSON.stringify(extra ?? '').slice(0, 300));
  if (!cond) failed++;
};
const req = async (method, path, token, body) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const login = await req('POST', '/auth/login', null, { username: 'admin', password: 'Admin12345' });
const t = login.json.data.accessToken;
const existing = (await req('GET', '/products/code/' + encodeURIComponent('АБПХ-0001'), t)).json.data;
check('поиск по коду АБПХ находит товар', existing?.abkhCode === 'АБПХ-0001', existing);
check('поиск по штрихкоду находит тот же товар', (await req('GET', '/products/code/' + existing.barcode, t)).json?.data?.id === existing.id);

const base = { name: 'Дубль-тест', categoryId: existing.categoryId, unit: 'т' };
const sameAbkh = await req('POST', '/products', t, { ...base, abkhCode: existing.abkhCode });
check('тот же код АБПХ → 409 PRODUCT_EXISTS с id товара', sameAbkh.status === 409 && sameAbkh.json.error.code === 'PRODUCT_EXISTS' && sameAbkh.json.error.details.productId === existing.id, sameAbkh.json);
const sameBarcode = await req('POST', '/products', t, { ...base, abkhCode: 'НОВЫЙ-КОД-1', barcode: existing.barcode });
check('тот же штрихкод → 409', sameBarcode.status === 409, sameBarcode.json);
const crossed = await req('POST', '/products', t, { ...base, abkhCode: 'НОВЫЙ-КОД-2', barcode: existing.abkhCode });
check('штрихкод = чужой код АБПХ → 409', crossed.status === 409, crossed.json);
const other = (await req('GET', '/products/code/' + encodeURIComponent('АБПХ-0002'), t)).json.data;
const editClash = await req('PATCH', `/products/${other.id}`, t, { barcode: existing.barcode });
check('редактирование с чужим штрихкодом → 409', editClash.status === 409, editClash.json);
const editSelf = await req('PATCH', `/products/${existing.id}`, t, { abkhCode: existing.abkhCode, barcode: existing.barcode });
check('сохранение товара со своими же кодами → 200', editSelf.status === 200, editSelf.json);

console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);
