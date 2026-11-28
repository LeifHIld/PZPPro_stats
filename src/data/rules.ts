// Ручная смена категории и правила «всегда относить магазин к категории» (задача R-12, план 001 v2).

import type { Db } from './db';
import { recategorizeAll } from './categorize';

/**
 * Меняет категорию операции. С «всегда» — запоминает правило для магазина и сразу применяет его
 * к остальным операциям этого магазина (кроме тех, что человек уже поправил сам).
 */
export async function changeCategory(db: Db, opId: string, categoryId: string, always: boolean, now: number): Promise<void> {
  const op = await db.getOperation(opId);
  if (!op) throw new Error('Операция не найдена');
  await db.putOperations([{ ...op, categoryId, categoryManual: true }]);
  if (always) {
    await db.putRule({ merchantKey: op.merchantKey, categoryId, at: now });
    await recategorizeAll(db);
  }
}

/** Убирает правило: операции магазина снова угадываются по типу магазина (ручные правки остаются). */
export async function removeRule(db: Db, merchantKey: string): Promise<void> {
  await db.deleteRule(merchantKey);
  await recategorizeAll(db);
}
