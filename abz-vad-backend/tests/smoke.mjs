/**
 * Сквозной смоук-тест складских процессов на живом сервере: node tests/smoke.mjs [baseUrl]
 * Запускать на БД разработки после seed — создаёт реальные документы.
 *
 *  1. Заявка кладовщика с новой позицией → согласование менеджером → снабжение (админ):
 *     карточка товара, привязка, заказ → поступление двумя накладными → «Выполнена».
 *  2. Заявка, обеспеченная перемещением → отгрузка → приёмка → заявка закрыта.
 *  3. Выдача по видам; списание с резервом → утверждение / отклонение.
 *  4. Права, идемпотентность, уведомления, аудит.
 */
import { randomUUID } from 'node:crypto';

const BASE = process.argv[2] ?? 'http://localhost:3000/api/v1';
let failed = 0;

async function call(method, path, { token, body, key } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const data = (r) => r.json?.data;

function check(name, cond, extra) {
  if (cond) console.log(`  ✔ ${name}`);
  else {
    failed++;
    console.log(`  ✘ ${name}`, extra ? JSON.stringify(extra).slice(0, 400) : '');
  }
}

const login = async (u, p) => data(await call('POST', '/auth/login', { body: { username: u, password: p } }));
const s1 = await login('sklad1', 'Sklad12345');
const s3 = await login('sklad3', 'Sklad12345');
const mgr = await login('manager', 'Manager12345');
const adm = await login('admin', 'Admin12345');
const T = { s1: s1.accessToken, s3: s3.accessToken, mgr: mgr.accessToken, adm: adm.accessToken };
const whInert = s1.user.warehouses.find((w) => w.name === 'Склад инертных материалов').id;
const whSite2 = s3.user.warehouses[0].id;
const stockOf = async (productId, warehouseId) =>
  data(await call('GET', `/stocks/product/${productId}`, { token: T.adm })).find((s) => s.warehouseId === warehouseId);
const product = async (code) => data(await call('GET', `/products/code/${encodeURIComponent(code)}`, { token: T.adm }));

console.log(`Смоук-тест ${BASE}`);

console.log('Входящие из тестовых данных');
const inboxMgr = data(await call('GET', '/requests?inbox=true', { token: T.mgr }));
check('менеджер видит заявку на согласование', inboxMgr?.some((r) => r.status === 'PENDING_APPROVAL'), inboxMgr);
const inboxAdm = data(await call('GET', '/requests?inbox=true', { token: T.adm }));
check('админ видит заявку в снабжении с новой позицией', inboxAdm?.some((r) => r.status === 'APPROVED' && r.items.some((i) => !i.productId)), inboxAdm);
const inboxS1 = data(await call('GET', '/requests?inbox=true', { token: T.s1 }));
check('кладовщик видит ожидаемую поставку', inboxS1?.some((r) => r.status === 'IN_PROGRESS' && r.supplier), inboxS1);

console.log('1. Заявка → согласование → закупка → поступление по накладным');
const sand = await product('АБПХ-0010');
const newName = `Песок кварцевый фр. 0,4–0,8 (тест ${Date.now() % 100000})`;
const created = await call('POST', '/requests', {
  token: T.s1,
  key: randomUUID(),
  body: {
    warehouseId: whInert,
    items: [
      { productId: sand.id, quantity: '100' },
      { itemName: newName, unit: 'т', quantity: '20' },
    ],
    reason: 'Пополнение (смоук-тест)',
  },
});
const rid = data(created)?.id;
check('черновик создан, новая позиция без карточки', created.status === 201 && data(created).items.some((i) => i.itemName && !i.productId), created.json);
check('чужой черновик не виден менеджеру', (await call('GET', `/requests/${rid}`, { token: T.mgr })).status === 404);
check('кладовщик отправил → На согласовании', data(await call('POST', `/requests/${rid}/submit`, { token: T.s1 }))?.status === 'PENDING_APPROVAL');
check('кладовщик не может согласовать → 403', (await call('POST', `/requests/${rid}/approve`, { token: T.s1 })).status === 403);
const notesMgr = data(await call('GET', '/notifications?unreadOnly=true', { token: T.mgr }));
check('менеджер получил уведомление о заявке', notesMgr?.some((n) => n.entityId === rid && n.notificationType === 'REQUEST_PENDING_APPROVAL'));
check('перемещением нельзя — есть новая позиция → 400', (await call('POST', `/requests/${rid}/fulfil-transfer`, { token: T.mgr, body: { sourceWarehouseId: whSite2 } })).status === 400);
const appr = await call('POST', `/requests/${rid}/approve`, { token: T.mgr });
check('менеджер согласовал → В снабжении', data(appr)?.status === 'APPROVED', appr.json);
const notesAdm = data(await call('GET', '/notifications?unreadOnly=true', { token: T.adm }));
check('админ получил «Новая заявка в снабжение»', notesAdm?.some((n) => n.entityId === rid && n.notificationType === 'REQUEST_TO_PROCURE'));
check('менеджер не может заказать → 403', (await call('POST', `/requests/${rid}/order`, { token: T.mgr, body: { supplier: 'X' } })).status === 403);
check('заказ с непривязанной позицией → 400', (await call('POST', `/requests/${rid}/order`, { token: T.adm, body: { supplier: 'ООО Карьер' } })).status === 400);

const cat = data(await call('GET', '/categories', { token: T.adm })).find((c) => c.name === 'Песок');
const dup = await call('POST', '/products', { token: T.adm, body: { name: newName, categoryId: cat.id, abkhCode: sand.abkhCode, unit: 'т' } });
check('создание карточки с занятым кодом → 409 PRODUCT_EXISTS', dup.status === 409 && dup.json.error.code === 'PRODUCT_EXISTS');
const code = `АБПХ-T${Date.now() % 1000000}`;
const np = data(await call('POST', '/products', { token: T.adm, body: { name: newName, categoryId: cat.id, abkhCode: code, unit: 'т' } }));
const newItem = data(await call('GET', `/requests/${rid}`, { token: T.adm })).items.find((i) => !i.productId);
const linked = await call('PATCH', `/requests/${rid}/items/${newItem.id}/link`, { token: T.adm, body: { productId: np.id } });
check('новая позиция привязана к карточке', data(linked)?.items.every((i) => i.productId), linked.json);
const ord = await call('POST', `/requests/${rid}/order`, { token: T.adm, body: { supplier: 'ООО «Карьер-Сервис»', orderNumber: 'СЧ-77', expectedDate: '2026-12-01' } });
check('заказано → В исполнении', data(ord)?.status === 'IN_PROGRESS' && data(ord).supplier, ord.json);
check('кладовщик получил «Ожидается поставка»', data(await call('GET', '/notifications?unreadOnly=true', { token: T.s1 }))?.some((n) => n.entityId === rid && n.notificationType === 'REQUEST_ORDERED'));

const req1 = data(await call('GET', `/requests/${rid}`, { token: T.s1 }));
const sandItem = req1.items.find((i) => i.productId === sand.id);
const npItem = req1.items.find((i) => i.productId === np.id);
const sandBefore = Number((await stockOf(sand.id, whInert)).quantity);
check('менеджер не оформляет поступление → 403', (await call('POST', `/requests/${rid}/receive`, { token: T.mgr, key: randomUUID(), body: { documentNumber: '1', items: [{ itemId: sandItem.id, quantity: '1' }] } })).status === 403);
const over = await call('POST', `/requests/${rid}/receive`, { token: T.s1, key: randomUUID(), body: { documentNumber: 'ТН-1', items: [{ itemId: sandItem.id, quantity: '101' }] } });
check('больше заказанного → 400', over.status === 400, over.json);
const k1 = randomUUID();
const recvBody = { documentNumber: 'ТН-501', documentDate: '2026-11-18', items: [{ itemId: sandItem.id, quantity: '60' }, { itemId: npItem.id, quantity: '20' }] };
const rcv1 = await call('POST', `/requests/${rid}/receive`, { token: T.s1, key: k1, body: recvBody });
const rcv1again = await call('POST', `/requests/${rid}/receive`, { token: T.s1, key: k1, body: recvBody });
check('1-я накладная → Частично получена', data(rcv1)?.status === 'PARTIALLY_RECEIVED', rcv1.json);
check('повтор с тем же ключом не провёл второй раз', data(rcv1again)?.operations?.length === 1, data(rcv1again)?.operations);
check('остаток песка +60', Number((await stockOf(sand.id, whInert)).quantity) - sandBefore === 60);
const rcv2 = await call('POST', `/requests/${rid}/receive`, { token: T.s1, key: randomUUID(), body: { documentNumber: 'ТН-502', items: [{ itemId: sandItem.id, quantity: '40' }] } });
check('2-я накладная → Выполнена, 2 прихода', data(rcv2)?.status === 'DONE' && data(rcv2).operations.length === 2, rcv2.json);
const opId = data(rcv2).operations[0].id;
const op = data(await call('GET', `/operations/${opId}`, { token: T.s1 }));
check('приход связан с заявкой и накладной', op?.requestId === rid && op.documentNumber === 'ТН-501' && op.supplier, op);

console.log('2. Заявка, обеспеченная перемещением');
const shch = await product('АБПХ-0001');
const r2 = data(await call('POST', '/requests', { token: T.s3, key: randomUUID(), body: { warehouseId: whSite2, items: [{ productId: shch.id, quantity: '15' }], reason: 'Срочно на площадку №2' } }));
await call('POST', `/requests/${r2.id}/submit`, { token: T.s3 });
const ft = await call('POST', `/requests/${r2.id}/fulfil-transfer`, { token: T.mgr, body: { sourceWarehouseId: whInert } });
check('обеспечение перемещением → В исполнении', data(ft)?.status === 'IN_PROGRESS' && data(ft).fulfillment === 'TRANSFER' && data(ft).transfers.length === 1, ft.json);
const tid = data(ft).transfers[0].id;
const tr = data(await call('GET', `/transfers/${tid}`, { token: T.s1 }));
check('перемещение создано одобренным, связано с заявкой', tr?.status === 'APPROVED' && tr.requestId === r2.id, tr);
await call('POST', `/transfers/${tid}/ship`, { token: T.s1, key: randomUUID() });
await call('POST', `/transfers/${tid}/receive`, { token: T.s3, key: randomUUID(), body: { items: [{ itemId: tr.items[0].id, receivedQuantity: '15' }] } });
const r2done = data(await call('GET', `/requests/${r2.id}`, { token: T.s3 }));
check('после приёмки перемещения заявка выполнена', r2done?.status === 'DONE' && r2done.items[0].receivedQuantity === '15', r2done);

console.log('3. Выдача и списание');
const noRecipient = await call('POST', '/operations/expense', { token: T.s1, key: randomUUID(), body: { warehouseId: whInert, expenseKind: 'PRODUCTION', items: [{ productId: sand.id, quantity: '1' }] } });
check('выдача без получателя → 400', noRecipient.status === 400);
const prod = await call('POST', '/operations/expense', { token: T.s1, key: randomUUID(), body: { warehouseId: whInert, expenseKind: 'PRODUCTION', recipient: 'АБС-1, смена 1', items: [{ productId: sand.id, quantity: '5' }] } });
check('выдача в производство проведена сразу', prod.status === 201 && data(prod).status === 'COMPLETED' && data(prod).recipient, prod.json);
const before = await stockOf(sand.id, whInert);
const wo = await call('POST', '/operations/expense', { token: T.s1, key: randomUUID(), body: { warehouseId: whInert, expenseKind: 'WRITE_OFF', basis: 'Подмочен, слежался', items: [{ productId: sand.id, quantity: '3' }] } });
check('списание → На согласовании', data(wo)?.status === 'PENDING_APPROVAL', wo.json);
const mid = await stockOf(sand.id, whInert);
check('списание зарезервировано, остаток пока не изменён', Number(mid.quantity) === Number(before.quantity) && Number(mid.reservedQuantity) - Number(before.reservedQuantity) === 3);
check('кладовщик не утверждает списание → 403', (await call('POST', `/operations/${data(wo).id}/approve`, { token: T.s1 })).status === 403);
const ap = await call('POST', `/operations/${data(wo).id}/approve`, { token: T.mgr });
const after = await stockOf(sand.id, whInert);
check('менеджер утвердил: остаток −3, резерв снят', data(ap)?.status === 'COMPLETED' && Number(before.quantity) - Number(after.quantity) === 3 && after.reservedQuantity === before.reservedQuantity, ap.json);
const wo2 = data(await call('POST', '/operations/expense', { token: T.s1, key: randomUUID(), body: { warehouseId: whInert, expenseKind: 'WRITE_OFF', basis: 'Тест отклонения', items: [{ productId: sand.id, quantity: '2' }] } }));
const rj = await call('POST', `/operations/${wo2.id}/reject`, { token: T.mgr, body: { reason: 'Не подтверждено актом' } });
const after2 = await stockOf(sand.id, whInert);
check('отклонение: остаток прежний, резерв снят', data(rj)?.status === 'REJECTED' && after2.quantity === after.quantity && after2.reservedQuantity === after.reservedQuantity, rj.json);

console.log('4. Движение товара');
const mvAll = data(await call('GET', `/stocks/product/${sand.id}/movements`, { token: T.adm }));
check('остаток по движениям = фактическому остатку', mvAll?.closingBalance === mvAll?.currentQuantity, mvAll && { closing: mvAll.closingBalance, current: mvAll.currentQuantity });
check('приход − расход + начальный = конечный', mvAll && Math.abs(Number(mvAll.openingBalance) + Number(mvAll.totalIn) - Number(mvAll.totalOut) - Number(mvAll.closingBalance)) < 1e-9);
const mvWh = data(await call('GET', `/stocks/product/${sand.id}/movements?warehouseId=${whInert}`, { token: T.s1 }));
const whStock = await stockOf(sand.id, whInert);
check('по складу: конечный остаток = остатку склада', mvWh?.closingBalance === whStock.quantity, { closing: mvWh?.closingBalance, stock: whStock.quantity });
check('в движении есть приход по накладной и выдача с получателем', mvWh?.rows.some((r) => r.documentNumber === 'ТН-501') && mvWh.rows.some((r) => Number(r.quantity) < 0 && r.counterparty));
const today = new Date().toISOString().slice(0, 10);
const mvToday = data(await call('GET', `/stocks/product/${sand.id}/movements?warehouseId=${whInert}&dateFrom=${today}&dateTo=${today}`, { token: T.s1 }));
check('за сегодня: начальный остаток учитывает прошлые движения', mvToday && Math.abs(Number(mvToday.openingBalance) + Number(mvToday.totalIn) - Number(mvToday.totalOut) - Number(whStock.quantity)) < 1e-9, mvToday && { o: mvToday.openingBalance, i: mvToday.totalIn, out: mvToday.totalOut });
check('чужой склад в движении → 403', (await call('GET', `/stocks/product/${sand.id}/movements?warehouseId=${whSite2}`, { token: T.s1 })).status === 403);
const bitumMv = data(await call('GET', `/stocks/product/${(await product('АБПХ-0020')).id}/movements`, { token: T.adm }));
check('ожидаемые поступления по заказанной заявке', bitumMv?.expected?.some((e) => e.kind === 'REQUEST'), bitumMv?.expected);

console.log('5. Сводка и аудит');
const dash = data(await call('GET', '/dashboard/summary', { token: T.mgr }));
check('сводка менеджера содержит входящие', typeof dash?.requestsInbox === 'number' && typeof dash.writeOffsToApprove === 'number', dash);
const audit = data(await call('GET', `/audit?entityType=REQUEST&entityId=${rid}`, { token: T.adm }));
check('аудит заявки: создание, отправка, согласование, привязка, заказ, 2 поступления', audit?.length >= 7, audit?.map((a) => a.action));

console.log(failed ? `\nПровалено проверок: ${failed}` : '\nВсе проверки пройдены');
process.exit(failed ? 1 : 0);
