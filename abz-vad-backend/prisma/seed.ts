/**
 * Начальные данные для РАЗРАБОТКИ и демонстрации (ТЗ, п. 19.4: тестовые данные
 * не являются постоянным источником — в продакшене seed не запускается).
 *
 * Начальные остатки заводятся операциями прихода, чтобы у каждого остатка
 * была история движения.
 */
import bcrypt from 'bcryptjs';

import { prisma } from '../src/config/database.js';
import { Prisma, type RoleName } from '../generated/prisma/client.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Seed запрещён в production.');
  process.exit(1);
}

const USERS: { username: string; fullName: string; role: RoleName; password: string; warehouses: string[] }[] = [
  { username: 'admin', fullName: 'Администратор Системы', role: 'ADMIN', password: 'Admin12345', warehouses: [] },
  { username: 'manager', fullName: 'Петрова Анна Сергеевна', role: 'MANAGER', password: 'Manager12345', warehouses: ['Склад инертных материалов', 'Битумохранилище', 'Склад ТМЦ', 'Склад площадки №2'] },
  { username: 'sklad1', fullName: 'Иванов Сергей Петрович', role: 'WAREHOUSEMAN', password: 'Sklad12345', warehouses: ['Склад инертных материалов', 'Битумохранилище'] },
  { username: 'sklad2', fullName: 'Кузнецов Дмитрий Олегович', role: 'WAREHOUSEMAN', password: 'Sklad12345', warehouses: ['Склад ТМЦ'] },
  { username: 'sklad3', fullName: 'Смирнов Алексей Викторович', role: 'WAREHOUSEMAN', password: 'Sklad12345', warehouses: ['Склад площадки №2'] },
];

const SITES = [
  {
    name: 'АБЗ — основная площадка',
    address: 'Промзона, ул. Заводская, 1',
    warehouses: [
      { name: 'Склад инертных материалов', description: 'Щебень, песок, минеральный порошок' },
      { name: 'Битумохранилище', description: 'Битум и добавки' },
      { name: 'Склад ТМЦ', description: 'Запчасти, инструмент, спецодежда, расходники' },
    ],
  },
  {
    name: 'Площадка №2',
    address: 'Трасса Р-22, 145 км',
    warehouses: [{ name: 'Склад площадки №2', description: 'Мобильная площадка' }],
  },
];

const CATEGORIES = [
  'Щебень',
  'Песок',
  'Битум',
  'Цемент',
  'Минеральный порошок',
  'Добавки',
  'Запасные части',
  'Электронные компоненты',
  'Инструменты',
  'Спецодежда',
  'Расходные материалы',
];

const PRODUCTS: { code: string; barcode?: string; name: string; category: string; unit: string; min?: string; stock: Record<string, string> }[] = [
  { code: 'АБПХ-0001', barcode: '4600000000011', name: 'Щебень гранитный фр. 5–20', category: 'Щебень', unit: 'т', min: '200', stock: { 'Склад инертных материалов': '1250.5', 'Склад площадки №2': '180' } },
  { code: 'АБПХ-0002', name: 'Щебень гранитный фр. 20–40', category: 'Щебень', unit: 'т', min: '150', stock: { 'Склад инертных материалов': '860' } },
  { code: 'АБПХ-0003', name: 'Щебень известняковый фр. 5–10', category: 'Щебень', unit: 'т', min: '100', stock: { 'Склад инертных материалов': '95' } },
  { code: 'АБПХ-0010', name: 'Песок природный мелкий', category: 'Песок', unit: 'т', min: '300', stock: { 'Склад инертных материалов': '1540', 'Склад площадки №2': '220' } },
  { code: 'АБПХ-0011', name: 'Песок из отсевов дробления', category: 'Песок', unit: 'т', min: '150', stock: { 'Склад инертных материалов': '610' } },
  { code: 'АБПХ-0020', barcode: '4600000000202', name: 'Битум нефтяной дорожный БНД 70/100', category: 'Битум', unit: 'т', min: '50', stock: { 'Битумохранилище': '182.75' } },
  { code: 'АБПХ-0021', name: 'Битум нефтяной дорожный БНД 100/130', category: 'Битум', unit: 'т', min: '30', stock: { 'Битумохранилище': '64.2' } },
  { code: 'АБПХ-0030', name: 'Цемент ЦЕМ I 42,5Н', category: 'Цемент', unit: 'т', min: '20', stock: { 'Склад инертных материалов': '48' } },
  { code: 'АБПХ-0040', name: 'Порошок минеральный МП-1', category: 'Минеральный порошок', unit: 'т', min: '40', stock: { 'Склад инертных материалов': '132' } },
  { code: 'АБПХ-0050', name: 'Адгезионная присадка «Амдор-10»', category: 'Добавки', unit: 'кг', min: '500', stock: { 'Битумохранилище': '1200' } },
  { code: 'АБПХ-0051', name: 'Стабилизирующая добавка (целлюлозное волокно)', category: 'Добавки', unit: 'кг', min: '300', stock: { 'Битумохранилище': '250' } },
  { code: 'АБПХ-0100', barcode: '4600000001001', name: 'Подшипник 22220 EK', category: 'Запасные части', unit: 'шт', min: '4', stock: { 'Склад ТМЦ': '10' } },
  { code: 'АБПХ-0101', name: 'Ремень клиновой SPB 2500', category: 'Запасные части', unit: 'шт', min: '6', stock: { 'Склад ТМЦ': '14' } },
  { code: 'АБПХ-0110', name: 'Датчик температуры ТСП-100', category: 'Электронные компоненты', unit: 'шт', min: '2', stock: { 'Склад ТМЦ': '5' } },
  { code: 'АБПХ-0120', name: 'Ключ гаечный комбинированный 24 мм', category: 'Инструменты', unit: 'шт', stock: { 'Склад ТМЦ': '8' } },
  { code: 'АБПХ-0130', name: 'Костюм сигнальный летний', category: 'Спецодежда', unit: 'шт', min: '10', stock: { 'Склад ТМЦ': '36' } },
  { code: 'АБПХ-0131', name: 'Перчатки х/б с ПВХ', category: 'Спецодежда', unit: 'пар', min: '100', stock: { 'Склад ТМЦ': '420' } },
  { code: 'АБПХ-0140', name: 'Масло индустриальное И-40А', category: 'Расходные материалы', unit: 'л', min: '200', stock: { 'Склад ТМЦ': '640', 'Склад площадки №2': '80' } },
];

async function main() {
  console.log('Seed АБЗ-ВАД…');

  for (const name of ['ADMIN', 'MANAGER', 'WAREHOUSEMAN'] as const) {
    const description = { ADMIN: 'Администратор', MANAGER: 'Менеджер (диспетчер)', WAREHOUSEMAN: 'Кладовщик' }[name];
    await prisma.role.upsert({ where: { name }, create: { name, description }, update: { description } });
  }

  const warehouseIds = new Map<string, number>();
  for (const s of SITES) {
    const site = await prisma.site.upsert({ where: { name: s.name }, create: { name: s.name, address: s.address }, update: {} });
    for (const w of s.warehouses) {
      const wh = await prisma.warehouse.upsert({
        where: { siteId_name: { siteId: site.id, name: w.name } },
        create: { siteId: site.id, name: w.name, description: w.description },
        update: {},
      });
      warehouseIds.set(w.name, wh.id);
    }
  }

  const categoryIds = new Map<string, number>();
  for (const name of CATEGORIES) {
    const c = await prisma.category.upsert({ where: { name }, create: { name }, update: {} });
    categoryIds.set(name, c.id);
  }

  const userIds = new Map<string, number>();
  for (const u of USERS) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: u.role } });
    const user = await prisma.user.upsert({
      where: { username: u.username },
      create: { username: u.username, fullName: u.fullName, roleId: role.id, passwordHash: await bcrypt.hash(u.password, 12) },
      update: {},
    });
    userIds.set(u.username, user.id);
    for (const w of u.warehouses) {
      const warehouseId = warehouseIds.get(w)!;
      await prisma.userWarehouse.upsert({
        where: { userId_warehouseId: { userId: user.id, warehouseId } },
        create: { userId: user.id, warehouseId },
        update: {},
      });
    }
  }

  const alreadySeeded = (await prisma.stockOperation.count()) > 0;
  const adminId = userIds.get('admin')!;

  for (const p of PRODUCTS) {
    const product = await prisma.product.upsert({
      where: { abkhCode: p.code },
      create: {
        abkhCode: p.code,
        barcode: p.barcode ?? null,
        name: p.name,
        categoryId: categoryIds.get(p.category)!,
        unit: p.unit,
        minStock: p.min ?? null,
      },
      update: {},
    });
    if (alreadySeeded) continue;

    for (const [warehouseName, quantity] of Object.entries(p.stock)) {
      const warehouseId = warehouseIds.get(warehouseName)!;
      await prisma.$transaction(async (tx) => {
        const year = new Date().getUTCFullYear();
        const counter = await tx.documentCounter.upsert({
          where: { id: `ПР-${year}` },
          create: { id: `ПР-${year}`, value: 1 },
          update: { value: { increment: 1 } },
        });
        await tx.stockOperation.create({
          data: {
            operationNumber: `ПР-${year}-${String(counter.value).padStart(6, '0')}`,
            operationType: 'RECEIPT',
            warehouseId,
            userId: adminId,
            status: 'COMPLETED',
            basis: 'Ввод начальных остатков',
            completedAt: new Date(),
            items: { create: { productId: product.id, quantity, unit: p.unit } },
          },
        });
        await tx.warehouseStock.upsert({
          where: { warehouseId_productId: { warehouseId, productId: product.id } },
          create: { warehouseId, productId: product.id, quantity: new Prisma.Decimal(quantity) },
          update: { quantity: { increment: new Prisma.Decimal(quantity) } },
        });
      });
    }
  }

  if ((await prisma.request.count()) === 0) await seedProcesses(warehouseIds, userIds);

  await prisma.auditLog.create({ data: { userId: adminId, action: 'SEED', entityType: 'SYSTEM', newValues: { note: 'Начальные данные для разработки' } } });

  console.log('\nГотово. Учётные записи для входа:');
  for (const u of USERS) console.log(`  ${u.role.padEnd(13)} ${u.username.padEnd(8)} / ${u.password}`);
}

async function docNumber(prefix: string) {
  const id = `${prefix}-${new Date().getUTCFullYear()}`;
  const c = await prisma.documentCounter.upsert({ where: { id }, create: { id, value: 1 }, update: { value: { increment: 1 } } });
  return `${id}-${String(c.value).padStart(6, '0')}`;
}

/** Демонстрация процессов: заявки в разных статусах и списание на согласовании. */
async function seedProcesses(wh: Map<string, number>, users: Map<string, number>) {
  const product = async (code: string) => prisma.product.findUniqueOrThrow({ where: { abkhCode: code } });
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000);
  const sklad1 = users.get('sklad1')!;
  const sklad2 = users.get('sklad2')!;
  const manager = users.get('manager')!;
  const admin = users.get('admin')!;

  // 1. Кладовщик → ждёт согласования менеджером.
  const sh = await product('АБПХ-0001');
  await prisma.request.create({
    data: {
      requestNumber: await docNumber('ЗВ'),
      warehouseId: wh.get('Склад инертных материалов')!,
      createdById: sklad1,
      status: 'PENDING_APPROVAL',
      reason: 'Плановое пополнение под выпуск смеси на следующую неделю',
      items: { create: [{ productId: sh.id, quantity: '300', unit: sh.unit }] },
      history: { create: [{ status: 'DRAFT', userId: sklad1 }, { status: 'PENDING_APPROVAL', userId: sklad1 }] },
    },
  });

  // 2. Согласована, в снабжении, есть новая позиция без карточки.
  const belt = await product('АБПХ-0101');
  await prisma.request.create({
    data: {
      requestNumber: await docNumber('ЗВ'),
      warehouseId: wh.get('Склад ТМЦ')!,
      createdById: sklad2,
      approvedById: manager,
      status: 'APPROVED',
      fulfillment: 'PURCHASE',
      reason: 'Ремонт погрузчика JCB, плановое ТО',
      items: {
        create: [
          { productId: belt.id, quantity: '4', unit: belt.unit },
          { itemName: 'Фильтр масляный JCB 320/04133', quantity: '6', unit: 'шт', comment: 'Оригинал или аналог Mann' },
        ],
      },
      history: { create: [{ status: 'DRAFT', userId: sklad2 }, { status: 'PENDING_APPROVAL', userId: sklad2 }, { status: 'APPROVED', userId: manager }] },
    },
  });

  // 3. Заказано у поставщика — склад ждёт поставку.
  const bitum = await product('АБПХ-0020');
  const amdor = await product('АБПХ-0050');
  await prisma.request.create({
    data: {
      requestNumber: await docNumber('ЗВ'),
      warehouseId: wh.get('Битумохранилище')!,
      createdById: sklad1,
      approvedById: manager,
      orderedById: admin,
      orderedAt: day(-1),
      status: 'IN_PROGRESS',
      fulfillment: 'PURCHASE',
      supplier: 'ООО «НефтьСнаб»',
      orderNumber: 'СЧ-1452',
      expectedDate: new Date(day(3).toISOString().slice(0, 10) + 'T00:00:00.000Z'),
      reason: 'Остаток битума ниже нормы на сезон',
      items: {
        create: [
          { productId: bitum.id, quantity: '60', unit: bitum.unit },
          { productId: amdor.id, quantity: '500', unit: amdor.unit },
        ],
      },
      history: {
        create: [
          { status: 'DRAFT', userId: sklad1 },
          { status: 'PENDING_APPROVAL', userId: sklad1 },
          { status: 'APPROVED', userId: manager },
          { status: 'IN_PROGRESS', userId: admin, reason: 'Заказ № СЧ-1452 у «ООО «НефтьСнаб»»' },
        ],
      },
    },
  });

  // 4. Списание на согласовании (количество зарезервировано).
  const gloves = await product('АБПХ-0131');
  const tmc = wh.get('Склад ТМЦ')!;
  await prisma.$transaction(async (tx) => {
    await tx.stockOperation.create({
      data: {
        operationNumber: await docNumber('СП'),
        operationType: 'EXPENSE',
        expenseKind: 'WRITE_OFF',
        status: 'PENDING_APPROVAL',
        warehouseId: tmc,
        userId: sklad2,
        basis: 'Брак партии: порваны при распаковке',
        items: { create: { productId: gloves.id, quantity: '20', unit: gloves.unit } },
      },
    });
    await tx.warehouseStock.update({
      where: { warehouseId_productId: { warehouseId: tmc, productId: gloves.id } },
      data: { reservedQuantity: { increment: 20 } },
    });
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
