import type { Tx } from '../config/database.js';
import { Prisma } from '../../generated/prisma/client.js';
import { errors } from '../utils/http.js';
import { qty } from '../utils/decimal.js';

/**
 * Изменение остатков — единственное место в системе, где меняются
 * warehouse_stocks.quantity / reserved_quantity (ТЗ, п. 14).
 *
 * Все функции вызываются ТОЛЬКО внутри транзакции и используют атомарные
 * условные UPDATE: проверка «хватает ли доступного количества» и само
 * списание выполняются одним SQL-оператором. Две параллельные операции
 * не смогут израсходовать один и тот же остаток дважды (ТЗ, п. 14.3).
 *
 * Запросы параметризованы ($executeRaw с шаблонной строкой), SQL-инъекции исключены.
 */

type Qty = Prisma.Decimal | string;

async function productName(tx: Tx, productId: number) {
  const p = await tx.product.findUnique({ where: { id: productId }, select: { name: true, unit: true } });
  return p ? `${p.name}` : `#${productId}`;
}

/** Приход: остаток += quantity (строка остатка создаётся при необходимости). */
export async function increaseStock(tx: Tx, warehouseId: number, productId: number, quantity: Qty) {
  await tx.$executeRaw`
    INSERT INTO warehouse_stocks (warehouse_id, product_id, quantity, reserved_quantity, updated_at)
    VALUES (${warehouseId}, ${productId}, ${quantity.toString()}, 0, NOW(3))
    ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), updated_at = NOW(3)`;
}

/** Расход: остаток −= quantity, только если ДОСТУПНОГО (остаток − резерв) достаточно. */
export async function decreaseAvailable(tx: Tx, warehouseId: number, productId: number, quantity: Qty) {
  const q = quantity.toString();
  const affected = await tx.$executeRaw`
    UPDATE warehouse_stocks
       SET quantity = quantity - ${q}, updated_at = NOW(3)
     WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
       AND quantity - reserved_quantity >= ${q}`;
  if (affected !== 1) await throwInsufficient(tx, warehouseId, productId, quantity);
}

/** Резервирование под одобренное перемещение: резерв += quantity, если доступно. */
export async function reserve(tx: Tx, warehouseId: number, productId: number, quantity: Qty) {
  const q = quantity.toString();
  const affected = await tx.$executeRaw`
    UPDATE warehouse_stocks
       SET reserved_quantity = reserved_quantity + ${q}, updated_at = NOW(3)
     WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
       AND quantity - reserved_quantity >= ${q}`;
  if (affected !== 1) await throwInsufficient(tx, warehouseId, productId, quantity);
}

/** Снятие резерва (отмена одобренного перемещения). */
export async function releaseReserve(tx: Tx, warehouseId: number, productId: number, quantity: Qty) {
  const q = quantity.toString();
  const affected = await tx.$executeRaw`
    UPDATE warehouse_stocks
       SET reserved_quantity = reserved_quantity - ${q}, updated_at = NOW(3)
     WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
       AND reserved_quantity >= ${q}`;
  if (affected !== 1) throw errors.conflict('Несогласованность резерва. Обратитесь к администратору.', 'RESERVE_MISMATCH');
}

/** Отгрузка зарезервированного: остаток −= q и резерв −= q одновременно. */
export async function shipReserved(tx: Tx, warehouseId: number, productId: number, quantity: Qty) {
  const q = quantity.toString();
  const affected = await tx.$executeRaw`
    UPDATE warehouse_stocks
       SET quantity = quantity - ${q}, reserved_quantity = reserved_quantity - ${q}, updated_at = NOW(3)
     WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
       AND reserved_quantity >= ${q} AND quantity >= ${q}`;
  if (affected !== 1) throw errors.conflict('Зарезервированное количество не найдено. Обновите данные.', 'RESERVE_MISMATCH');
}

/**
 * Корректировка на величину delta (+/−). Уменьшение не может сделать
 * остаток меньше резерва — иначе будет нарушено одобренное перемещение.
 */
export async function adjustStock(tx: Tx, warehouseId: number, productId: number, delta: Prisma.Decimal) {
  if (delta.isZero()) return;
  if (delta.greaterThan(0)) return increaseStock(tx, warehouseId, productId, delta);
  return decreaseAvailable(tx, warehouseId, productId, delta.abs());
}

/** Блокирующее чтение строки остатка (SELECT ... FOR UPDATE) для инвентаризации. */
export async function lockStock(tx: Tx, warehouseId: number, productId: number) {
  const rows = await tx.$queryRaw<{ quantity: Prisma.Decimal; reserved_quantity: Prisma.Decimal }[]>`
    SELECT quantity, reserved_quantity FROM warehouse_stocks
     WHERE warehouse_id = ${warehouseId} AND product_id = ${productId}
     FOR UPDATE`;
  const row = rows[0];
  return {
    quantity: new Prisma.Decimal(row?.quantity ?? 0),
    reserved: new Prisma.Decimal(row?.reserved_quantity ?? 0),
  };
}

async function throwInsufficient(tx: Tx, warehouseId: number, productId: number, requested: Qty): Promise<never> {
  const stock = await tx.warehouseStock.findUnique({ where: { warehouseId_productId: { warehouseId, productId } } });
  const available = stock ? stock.quantity.minus(stock.reservedQuantity) : new Prisma.Decimal(0);
  const name = await productName(tx, productId);
  throw errors.insufficientStock(
    `Недостаточно «${name}»: доступно ${qty(available)}, требуется ${qty(requested)}`,
    { productId, warehouseId, available: qty(available), requested: qty(requested) },
  );
}
